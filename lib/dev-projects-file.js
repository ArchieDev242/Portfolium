// dev-only helpers that write projects to disk; imported only by the *.dev.js API route,
// so production builds never include them

import { readFile, writeFile, mkdir, rm, access, unlink, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import sharp from 'sharp';
import { build_project, merge_project, project_images, image_file_name, validate_project_form } from '@/lib/project-entry';

const ROOT = process.cwd();
const DATA_FILE = path.join(ROOT, 'data', 'projects.js');
const PUBLIC_PROJECTS_DIR = path.join(ROOT, 'public', 'projects');
const IMAGE_MAX_WIDTH = 1600;
const IMAGE_QUALITY = 82;
const IMAGE_MAX_BYTES = 25 * 1024 * 1024;

// hidden from the bundler so it loads the file from disk at request time
const import_fresh = new Function('url', 'return import(url)');

// loads a copy of the given source as a module, so edits are checked before touching the real file
const load_projects_source = async (source) => {
  const temp_file = path.join(os.tmpdir(), `portfolium-projects-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  await writeFile(temp_file, source);

  try
  {
    return await import_fresh(pathToFileURL(temp_file).href);
  }
  finally
  {
    await unlink(temp_file).catch(() => {});
  }
};

const read_source = async () => {
  const source = await readFile(DATA_FILE, 'utf8');
  const categories = (await load_projects_source(source)).projectsData.categories;
  return { source, categories };
};

export const read_projects = async () => (await read_source()).categories;

const exists = (file) => access(file).then(() => true, () => false);

// ---------- locating entries in the source text ----------

// index just past a string or comment starting at i, or i itself when there is none
const skip_string_or_comment = (source, i) => {
  const char = source[i];

  if(char === '"' || char === "'" || char === '`')
  {
    for(i++; i < source.length && source[i] !== char; i++)
    {
      if(source[i] === '\\') i++;
    }
    return i + 1;
  }
  if(char === '/' && source[i + 1] === '/')
  {
    const end = source.indexOf('\n', i);
    return end < 0 ? source.length : end;
  }
  if(char === '/' && source[i + 1] === '*')
  {
    const end = source.indexOf('*/', i + 2);
    return end < 0 ? source.length : end + 2;
  }
  return i;
};

// index of the bracket that closes the one at open_index, skipping strings and comments
const find_closing_bracket = (source, open_index) => {
  let depth = 0;

  for(let i = open_index; i < source.length; i++)
  {
    const skipped = skip_string_or_comment(source, i);
    if(skipped !== i)
    {
      i = skipped - 1;
      continue;
    }

    const char = source[i];
    if(char === '[' || char === '{') depth++;
    else if(char === ']' || char === '}')
    {
      depth--;
      if(depth === 0) return i;
    }
  }

  return -1;
};

const escape_regex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// the `projects: [ ... ]` list of a category group
const find_group_list = (source, group_name) => {
  const name_match = new RegExp(`name:\\s*${escape_regex(JSON.stringify(group_name))}\\s*,`).exec(source);
  if(!name_match) throw new Error(`Category group "${group_name}" not found in data/projects.js`);

  const projects_key = source.indexOf('projects:', name_match.index);
  const open = projects_key < 0 ? -1 : source.indexOf('[', projects_key);
  const close = open < 0 ? -1 : find_closing_bracket(source, open);
  if(close < 0) throw new Error(`Could not find the projects list of "${group_name}"`);

  return { open, close };
};

// start/end of every { ... } entry inside a list, in order (matches the loaded module's array order)
const list_entries = (source, open, close) => {
  const entries = [];

  for(let i = open + 1; i < close; i++)
  {
    const skipped = skip_string_or_comment(source, i);
    if(skipped !== i)
    {
      i = skipped - 1;
      continue;
    }
    if(source[i] === '{')
    {
      const end = find_closing_bracket(source, i);
      entries.push({ start: i, end });
      i = end;
    }
  }

  return entries;
};

const line_indent = (source, index) => {
  const line_start = source.lastIndexOf('\n', index - 1) + 1;
  return source.slice(line_start, index).match(/^\s*/)[0];
};

// JSON with unquoted keys and trailing commas, matching the style of data/projects.js
const to_js = (value, indent) => JSON.stringify(value, null, 2)
  .replace(/^(\s*)"([a-zA-Z_]\w*)":/gm, '$1$2:')
  .replace(/([^[{,\s])(?=\n\s*[\]}])/g, '$1,')
  .split('\n')
  .join(`\n${indent}`);

const insert_entry = (source, group_name, project) => {
  const { open, close } = find_group_list(source, group_name);

  let insert_at = close;
  while(insert_at > open && /\s/.test(source[insert_at - 1])) insert_at--;

  const last_char = source[insert_at - 1];
  const list_indent = line_indent(source, close);
  const entry_indent = `${list_indent}  `;
  const separator = last_char === '[' || last_char === ',' ? '' : ',';
  const closing = last_char === '[' ? `\n${list_indent}` : '';

  return `${source.slice(0, insert_at)}${separator}\n${entry_indent}${to_js(project, entry_indent)},${closing}${source.slice(insert_at)}`;
};

// top-level `key: value` pairs of an entry with their text ranges (value_end is inclusive)
const list_properties = (source, entry) => {
  const properties = [];
  let i = entry.start + 1;

  while(i < entry.end)
  {
    const skipped = skip_string_or_comment(source, i);
    if(skipped !== i || /[\s,]/.test(source[i]))
    {
      i = skipped !== i ? skipped : i + 1;
      continue;
    }

    const key_match = /^([a-zA-Z_$][\w$]*)\s*:\s*/.exec(source.slice(i, i + 200));
    if(!key_match) throw new Error(`Could not read the entry near: ${source.slice(i, i + 40)}`);

    const value_start = i + key_match[0].length;
    let value_end;
    if(source[value_start] === '[' || source[value_start] === '{')
    {
      value_end = find_closing_bracket(source, value_start);
    }
    else
    {
      let j = value_start;
      while(j < entry.end && source[j] !== ',' && source[j] !== '\n')
      {
        const after = skip_string_or_comment(source, j);
        j = after !== j ? after : j + 1;
      }
      value_end = j - 1;
      while(/\s/.test(source[value_end])) value_end--;
    }

    properties.push({ key: key_match[1], key_start: i, value_start, value_end });
    i = value_end + 1;
  }

  return properties;
};

// rewrites only the fields that changed, so editing one field gives a one-field diff
const patch_entry = (source, entry, original, project) => {
  const properties = list_properties(source, entry);
  const edits = [];

  for(const property of properties)
  {
    const indent = line_indent(source, property.key_start);

    if(!(property.key in project))
    {
      const line_start = source.lastIndexOf('\n', property.key_start - 1);
      let end = property.value_end + 1;
      while(source[end] === ' ' || source[end] === '\t') end++;
      if(source[end] === ',') end++;
      edits.push({ start: line_start, end, text: '' });
    }
    else if(!isDeepStrictEqual(original[property.key], project[property.key]))
    {
      edits.push({ start: property.value_start, end: property.value_end + 1, text: to_js(project[property.key], indent) });
    }
  }

  const added = Object.keys(project).filter((key) => !properties.some((property) => property.key === key));
  if(added.length)
  {
    const indent = properties.length ? line_indent(source, properties[0].key_start) : `${line_indent(source, entry.start)}  `;
    let insert_at = entry.end;
    while(/\s/.test(source[insert_at - 1])) insert_at--;
    const separator = source[insert_at - 1] === ',' || source[insert_at - 1] === '{' ? '' : ',';
    const text = added.map((key) => `\n${indent}${key}: ${to_js(project[key], indent)},`).join('');
    edits.push({ start: insert_at, end: insert_at, text: separator + text });
  }

  return edits
    .sort((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
};

// removes the entry, its trailing comma and the line it sat on
const remove_entry = (source, entry) => {
  let start = entry.start;
  const line_start = source.lastIndexOf('\n', start - 1);
  if(!source.slice(line_start + 1, start).trim()) start = line_start;

  let end = entry.end + 1;
  while(source[end] === ' ' || source[end] === '\t') end++;
  if(source[end] === ',') end++;

  return source.slice(0, start) + source.slice(end);
};

// where a project lives: its group, position and entry text range
const locate_project = (source, categories, slug) => {
  for(const category of categories)
  {
    const index = category.projects.findIndex((p) => p.slug === slug);
    if(index < 0) continue;

    const { open, close } = find_group_list(source, category.name);
    const entries = list_entries(source, open, close);
    if(entries.length !== category.projects.length) throw new Error(`Could not line up the entries of "${category.name}"`);

    return { group: category.name, project: category.projects[index], entry: entries[index] };
  }

  return null;
};

// ---------- images ----------

const check_files = (files) => files.flatMap((file) => [
  ...(file.type.startsWith('image/') ? [] : [`${file.name} is not an image.`]),
  ...(file.size > IMAGE_MAX_BYTES ? [`${file.name} is larger than 25 MB.`] : [])
]);

const save_image = async (file, target) => {
  const buffer = Buffer.from(await file.arrayBuffer());
  await sharp(buffer)
    .rotate()
    .resize({ width: IMAGE_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: IMAGE_QUALITY })
    .toFile(target);
};

const project_url = (slug, name) => `/projects/${slug}/${name}`;

// file on disk for an image URL that lives in this project's own folder, else null
const local_image_path = (slug, url) => {
  const prefix = project_url(slug, '');
  if(!url.startsWith(prefix)) return null;

  const name = url.slice(prefix.length);
  return name && name === path.basename(name) ? path.join(PUBLIC_PROJECTS_DIR, slug, name) : null;
};

// next free 01.webp, 02.webp ... names that clash with nothing on disk or in use
const free_image_names = async (image_dir, taken_urls, count) => {
  const taken = new Set([...(await readdir(image_dir).catch(() => [])), ...taken_urls.map((url) => path.basename(url))]);
  const names = [];

  for(let n = 1; names.length < count; n++)
  {
    const name = `${String(n).padStart(2, '0')}.webp`;
    if(!taken.has(name)) names.push(name);
  }

  return names;
};

// writes the new source after checking it loads and passes `verify`
const write_checked = async (next_source, verify) => {
  const loaded = await load_projects_source(next_source);
  const problem = verify(loaded);
  if(problem) throw new Error(problem);
  await writeFile(DATA_FILE, next_source);
};

// ---------- operations ----------

// saves the images as webp and adds the entry; undoes the images if the entry fails
export const create_project = async (form, image_files) => {
  const { source, categories } = await read_source();
  const taken_slugs = categories.flatMap((cat) => cat.projects.map((p) => p.slug));

  const problems = [...validate_project_form(form, image_files.length, taken_slugs), ...check_files(image_files)];
  if(!categories.some((cat) => cat.name === form.group)) problems.push(`Unknown category group "${form.group}".`);

  const image_dir = path.join(PUBLIC_PROJECTS_DIR, form.slug);
  if(!problems.length && await exists(image_dir)) problems.push(`public/projects/${form.slug}/ already exists.`);
  if(problems.length) return { ok: false, problems };

  const names = image_files.map((_, i) => image_file_name(i));
  const project = build_project(form, names.map((name) => project_url(form.slug, name)));

  await mkdir(image_dir, { recursive: true });
  try
  {
    for(let i = 0; i < image_files.length; i++) await save_image(image_files[i], path.join(image_dir, names[i]));

    await write_checked(insert_entry(source, form.group, project), (loaded) => (
      loaded.getProjectBySlug(form.slug) ? null : 'New entry did not load back from data/projects.js'
    ));
  }
  catch(err)
  {
    await rm(image_dir, { recursive: true, force: true });
    throw err;
  }

  return { ok: true, project };
};

// image_plan: final image order, each { existing: url } (already in the project) or { upload: index into image_files }
export const update_project = async (original_slug, form, image_plan, image_files) => {
  const { source, categories } = await read_source();
  const found = locate_project(source, categories, original_slug);
  if(!found) return { ok: false, problems: [`Project "${original_slug}" not found.`] };

  const taken_slugs = categories.flatMap((cat) => cat.projects.map((p) => p.slug)).filter((slug) => slug !== original_slug);
  const problems = [...validate_project_form(form, image_plan.length, taken_slugs), ...check_files(image_files)];
  if(form.slug !== original_slug) problems.push('The slug cannot change while editing (it is the page URL and image folder).');
  if(!categories.some((cat) => cat.name === form.group)) problems.push(`Unknown category group "${form.group}".`);

  const original_urls = project_images(found.project);
  for(const item of image_plan)
  {
    if('existing' in item && !original_urls.includes(item.existing)) problems.push(`Unknown image ${item.existing}.`);
    if('upload' in item && !image_files[item.upload]) problems.push('An uploaded image is missing.');
  }
  if(problems.length) return { ok: false, problems };

  const image_dir = path.join(PUBLIC_PROJECTS_DIR, original_slug);
  const kept_urls = image_plan.filter((item) => 'existing' in item).map((item) => item.existing);
  const upload_count = image_plan.length - kept_urls.length;
  const new_names = await free_image_names(image_dir, original_urls, upload_count);
  const created = [];

  let next_name = 0;
  const final_urls = image_plan.map((item) => ('existing' in item ? item.existing : project_url(original_slug, new_names[next_name++])));

  try
  {
    await mkdir(image_dir, { recursive: true });
    next_name = 0;
    for(const item of image_plan)
    {
      if(!('upload' in item)) continue;
      const target = path.join(image_dir, new_names[next_name++]);
      await save_image(image_files[item.upload], target);
      created.push(target);
    }

    const project = merge_project(found.project, build_project(form, final_urls));
    if(found.group === form.group && isDeepStrictEqual(project, found.project)) return { ok: true, project, unchanged: true };

    const next_source = found.group === form.group
      ? patch_entry(source, found.entry, found.project, project)
      : insert_entry(remove_entry(source, found.entry), form.group, project);

    await write_checked(next_source, (loaded) => {
      const group = loaded.projectsData.categories.find((cat) => cat.projects.some((p) => p.slug === original_slug));
      if(group?.name !== form.group) return 'Edited entry did not load back from data/projects.js';
      return isDeepStrictEqual(loaded.getProjectBySlug(original_slug), project) ? null : 'Edited entry loads back different from what was saved';
    });

    // images dropped from the project are deleted from its own folder (git can bring them back)
    for(const url of original_urls.filter((u) => !final_urls.includes(u)))
    {
      const file = local_image_path(original_slug, url);
      if(file) await rm(file, { force: true });
    }

    return { ok: true, project };
  }
  catch(err)
  {
    await Promise.all(created.map((file) => rm(file, { force: true })));
    throw err;
  }
};

// removes the entry and the project's own image folder
export const delete_project = async (slug) => {
  const { source, categories } = await read_source();
  const found = locate_project(source, categories, slug);
  if(!found) return { ok: false, problems: [`Project "${slug}" not found.`] };

  await write_checked(remove_entry(source, found.entry), (loaded) => (
    loaded.getProjectBySlug(slug) ? 'Entry is still in data/projects.js after deleting' : null
  ));

  if(slug && slug === path.basename(slug)) await rm(path.join(PUBLIC_PROJECTS_DIR, slug), { recursive: true, force: true });

  return { ok: true, project: found.project };
};
