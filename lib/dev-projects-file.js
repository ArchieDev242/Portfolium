// dev-only helpers that write new projects to disk; imported only by the *.dev.js API route,
// so production builds never include them

import { readFile, writeFile, mkdir, rm, access, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { build_project, image_file_name, validate_project_form } from '@/lib/project-entry';

const ROOT = process.cwd();
const DATA_FILE = path.join(ROOT, 'data', 'projects.js');
const PUBLIC_PROJECTS_DIR = path.join(ROOT, 'public', 'projects');
const IMAGE_MAX_WIDTH = 1600;
const IMAGE_QUALITY = 82;
const IMAGE_MAX_BYTES = 25 * 1024 * 1024;
const ENTRY_INDENT = '        ';

// hidden from the bundler so it loads the file from disk at request time
const import_fresh = new Function('url', 'return import(url)');

// loads a copy of the given source as a module, so edits are checked before touching the real file
const load_projects_source = async (source) => {
  const temp_file = path.join(os.tmpdir(), `portfolium-projects-${process.pid}-${Date.now()}.mjs`);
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

export const read_projects = async () => {
  const loaded = await load_projects_source(await readFile(DATA_FILE, 'utf8'));
  return loaded.projectsData.categories;
};

// index of the bracket that closes the one at open_index, skipping strings and comments
const find_closing_bracket = (source, open_index) => {
  let depth = 0;

  for(let i = open_index; i < source.length; i++)
  {
    const char = source[i];

    if(char === '"' || char === "'" || char === '`')
    {
      for(i++; i < source.length && source[i] !== char; i++)
      {
        if(source[i] === '\\') i++;
      }
    }
    else if(char === '/' && source[i + 1] === '/')
    {
      i = source.indexOf('\n', i);
      if(i < 0) return -1;
    }
    else if(char === '/' && source[i + 1] === '*')
    {
      i = source.indexOf('*/', i) + 1;
      if(i <= 0) return -1;
    }
    else if(char === '[' || char === '{') depth++;
    else if(char === ']' || char === '}')
    {
      depth--;
      if(depth === 0) return i;
    }
  }

  return -1;
};

// JSON with unquoted keys and trailing commas, matching the style of data/projects.js
const to_js = (value) => JSON.stringify(value, null, 2)
  .replace(/^(\s*)"([a-zA-Z_]\w*)":/gm, '$1$2:')
  .replace(/([^[{,\s])(?=\n\s*[\]}])/g, '$1,');

const insert_project = (source, group_name, project) => {
  const name_match = new RegExp(`name:\\s*${JSON.stringify(group_name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*,`).exec(source);
  if(!name_match) throw new Error(`Category group "${group_name}" not found in data/projects.js`);

  const projects_key = source.indexOf('projects:', name_match.index);
  const open_index = projects_key < 0 ? -1 : source.indexOf('[', projects_key);
  const close_index = open_index < 0 ? -1 : find_closing_bracket(source, open_index);
  if(close_index < 0) throw new Error(`Could not find the projects list of "${group_name}"`);

  let insert_at = close_index;
  while(insert_at > open_index && /\s/.test(source[insert_at - 1])) insert_at--;

  const last_char = source[insert_at - 1];
  const separator = last_char === '[' || last_char === ',' ? '' : ',';
  const entry = to_js(project).split('\n').map((line) => ENTRY_INDENT + line).join('\n');
  const closing = last_char === '[' ? '\n      ' : '';

  return `${source.slice(0, insert_at)}${separator}\n${entry},${closing}${source.slice(insert_at)}`;
};

const exists = (file) => access(file).then(() => true, () => false);

// saves the images as webp and adds the entry to data/projects.js; undoes the images if the entry fails
export const create_project = async (form, image_files) => {
  const source = await readFile(DATA_FILE, 'utf8');
  const categories = (await load_projects_source(source)).projectsData.categories;
  const taken_slugs = categories.flatMap((cat) => cat.projects.map((p) => p.slug));

  const problems = validate_project_form(form, image_files.length, taken_slugs);
  if(!categories.some((cat) => cat.name === form.group)) problems.push(`Unknown category group "${form.group}".`);
  for(const file of image_files)
  {
    if(!file.type.startsWith('image/')) problems.push(`${file.name} is not an image.`);
    if(file.size > IMAGE_MAX_BYTES) problems.push(`${file.name} is larger than 25 MB.`);
  }

  const image_dir = path.join(PUBLIC_PROJECTS_DIR, form.slug);
  if(!problems.length && await exists(image_dir)) problems.push(`public/projects/${form.slug}/ already exists.`);
  if(problems.length) return { ok: false, problems };

  const project = build_project(form, image_files.length);

  await mkdir(image_dir, { recursive: true });
  try
  {
    for(let i = 0; i < image_files.length; i++)
    {
      const buffer = Buffer.from(await image_files[i].arrayBuffer());
      await sharp(buffer)
        .rotate()
        .resize({ width: IMAGE_MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: IMAGE_QUALITY })
        .toFile(path.join(image_dir, image_file_name(i)));
    }

    const next_source = insert_project(source, form.group, project);
    const check = await load_projects_source(next_source);
    if(!check.getProjectBySlug(form.slug)) throw new Error('New entry did not load back from data/projects.js');

    await writeFile(DATA_FILE, next_source);
  }
  catch(err)
  {
    await rm(image_dir, { recursive: true, force: true });
    throw err;
  }

  return { ok: true, project };
};
