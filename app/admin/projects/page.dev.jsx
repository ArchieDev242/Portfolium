"use client";

// dev-only project editor: exists only under `npm run dev` (see pageExtensions in next.config.mjs)
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FaArrowLeft, FaArrowUp, FaArrowDown, FaTimes, FaStar, FaGithub, FaPlay, FaDownload, FaCheck, FaPlus, FaTrash, FaGamepad } from 'react-icons/fa';
import { EMPTY_PROJECT_FORM, slugify, build_project, project_to_form, project_images, validate_project_form } from '@/lib/project-entry';
import { withBasePath } from '@/lib/asset-path';

const API_URL = withBasePath('/api/dev/projects');
const INPUT_CLASS = 'bg-white/5 border border-white/10 rounded px-3 py-2 w-full focus:outline-none focus:border-accent-default disabled:opacity-50';

const Field = ({ label, hint, children, className = '' }) => (
  <label className = {`block ${className}`}>
    <span className = "block text-xs text-white/60 mb-1">
      {label}
      {hint && <span className = "text-white/30"> — {hint}</span>}
    </span>
    {children}
  </label>
);

const Section = ({ title, children }) => (
  <section className = "flex flex-col gap-4 border border-white/10 rounded-xl p-5">
    <h2 className = "text-sm font-semibold text-accent-default uppercase tracking-wide">{title}</h2>
    {children}
  </section>
);

const call_api = async (url, options) => {
  const response = await fetch(url, options);
  const data = await response.json();
  if(!data.ok) throw Object.assign(new Error('API'), { problems: data.problems || ['Request failed.'] });
  return data;
};

const ProjectsEditorPage = () => {
  const [groups, set_groups] = useState([]);
  const [editing_slug, set_editing_slug] = useState(null);
  const [form, set_form] = useState(EMPTY_PROJECT_FORM);
  const [slug_touched, set_slug_touched] = useState(false);
  // each image: { url } for one already in the project, or { file } for a newly picked one
  const [images, set_images] = useState([]);
  const [problems, set_problems] = useState([]);
  const [is_busy, set_is_busy] = useState(false);
  // true while a project is being fetched; the form is hidden so nothing typed gets overwritten
  const [is_loading, set_is_loading] = useState(false);
  const [confirm_delete, set_confirm_delete] = useState(false);
  const [done, set_done] = useState(null);

  const taken_slugs = groups.flatMap((group) => group.projects.map((p) => p.slug)).filter((slug) => slug !== editing_slug);
  const slug_taken = taken_slugs.includes(form.slug);

  const load_list = async () => {
    try
    {
      const data = await call_api(API_URL);
      set_groups(data.groups);
      set_form((prev) => ({ ...prev, group: prev.group || data.groups[0]?.name || '' }));
    }
    catch(err)
    {
      set_problems(err.problems || [err.message]);
    }
  };

  useEffect(() => { load_list(); }, []);

  // thumbnails: object URLs for new files (freed when the list changes), site URLs for existing ones
  const previews = useMemo(() => images.map((image) => (
    image.file ? URL.createObjectURL(image.file) : withBasePath(image.url)
  )), [images]);
  useEffect(() => () => previews.forEach((url) => url.startsWith('blob:') && URL.revokeObjectURL(url)), [previews]);

  const preview_project = build_project(form, previews);

  const start_new = () => {
    set_editing_slug(null);
    set_form({ ...EMPTY_PROJECT_FORM, group: form.group || groups[0]?.name || '' });
    set_slug_touched(false);
    set_images([]);
    set_problems([]);
    set_confirm_delete(false);
    set_done(null);
  };

  const start_edit = async (slug) => {
    set_problems([]);
    set_confirm_delete(false);
    set_done(null);
    set_is_loading(true);
    try
    {
      const data = await call_api(`${API_URL}?slug=${encodeURIComponent(slug)}`);
      set_editing_slug(slug);
      set_form(project_to_form(data.project, data.group));
      set_slug_touched(true);
      set_images(project_images(data.project).map((url) => ({ url })));
    }
    catch(err)
    {
      set_problems(err.problems || [err.message]);
    }
    finally
    {
      set_is_loading(false);
    }
  };

  const update_field = (field) => (e) => {
    const value = e.target.value;
    set_form((prev) => {
      const next = { ...prev, [field]: value };
      if(field === 'title' && !slug_touched) next.slug = slugify(value);
      return next;
    });
  };

  const handle_slug_change = (e) => {
    set_slug_touched(true);
    set_form((prev) => ({ ...prev, slug: slugify(e.target.value) }));
  };

  const add_images = (e) => {
    const picked = Array.from(e.target.files || []).filter((file) => file.type.startsWith('image/'));
    set_images((prev) => [...prev, ...picked.map((file) => ({ file }))]);
    e.target.value = '';
  };

  const move_image = (from, to) => {
    set_images((prev) => {
      if(to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const remove_image = (index) => set_images((prev) => prev.filter((_, i) => i !== index));

  const handle_submit = async (e) => {
    e.preventDefault();

    const found = validate_project_form(form, images.length, taken_slugs);
    set_problems(found);
    if(found.length) return;

    set_is_busy(true);
    try
    {
      const body = new FormData();
      const files = images.filter((image) => image.file);
      body.append('project', JSON.stringify(form));
      body.append('image_plan', JSON.stringify(images.map((image) => (
        image.file ? { upload: files.indexOf(image) } : { existing: image.url }
      ))));
      if(editing_slug) body.append('original_slug', editing_slug);
      files.forEach((image) => body.append('images', image.file));

      const data = await call_api(API_URL, { method: editing_slug ? 'PUT' : 'POST', body });
      set_done({ action: editing_slug ? 'saved' : 'added', project: data.project });
      await load_list();
    }
    catch(err)
    {
      set_problems(err.problems || [`Saving failed: ${err.message}`]);
    }
    finally
    {
      set_is_busy(false);
    }
  };

  const handle_delete = async () => {
    set_is_busy(true);
    try
    {
      const data = await call_api(`${API_URL}?slug=${encodeURIComponent(editing_slug)}`, { method: 'DELETE' });
      set_done({ action: 'deleted', project: data.project });
      await load_list();
    }
    catch(err)
    {
      set_problems(err.problems || [`Deleting failed: ${err.message}`]);
    }
    finally
    {
      set_is_busy(false);
      set_confirm_delete(false);
    }
  };

  const text_input = (field, label, props = {}) => (
    <Field label = {label} hint = {props.hint} className = {props.className}>
      <input value = {form[field]} onChange = {update_field(field)} placeholder = {props.placeholder} type = {props.type || 'text'} className = {INPUT_CLASS} />
    </Field>
  );

  const text_area = (field, label, hint, rows = 3) => (
    <Field label = {label} hint = {hint}>
      <textarea value = {form[field]} onChange = {update_field(field)} rows = {rows} className = {INPUT_CLASS} />
    </Field>
  );

  const project_list = (
    <aside className = "flex flex-col gap-4 xl:sticky xl:top-8">
      <button
        type = "button"
        onClick = {start_new}
        className = {`flex items-center gap-2 rounded-lg px-4 py-2 border ${!editing_slug && !done ? 'border-accent-default text-accent-default' : 'border-white/15 hover:border-white/40'}`}
      >
        <FaPlus /> New project
      </button>
      {groups.map((group) => (
        <div key = {group.name}>
          <h3 className = "text-xs uppercase tracking-wide text-white/40 mb-1">{group.name}</h3>
          <ul className = "flex flex-col">
            {group.projects.map((p) => (
              <li key = {p.slug}>
                <button
                  type = "button"
                  onClick = {() => start_edit(p.slug)}
                  className = {`w-full text-left text-sm rounded px-2 py-1.5 truncate ${editing_slug === p.slug ? 'bg-accent-default/15 text-accent-default' : 'text-white/70 hover:bg-white/5'}`}
                >
                  {p.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </aside>
  );

  const done_screen = done && (
    <div className = "flex flex-col items-center gap-6 text-center py-16">
      <FaCheck className = "text-5xl text-accent-default" />
      <h2 className = "text-3xl font-bold">&ldquo;{done.project.title}&rdquo; {done.action}</h2>
      <p className = "text-white/60 max-w-lg">
        {done.action === 'deleted'
          ? <>Removed from <code className = "text-accent-default">data/projects.js</code> and its folder <code className = "text-accent-default">public/projects/{done.project.slug}/</code> deleted.</>
          : <>Written to <code className = "text-accent-default">data/projects.js</code> and <code className = "text-accent-default">public/projects/{done.project.slug}/</code>.</>}
        {' '}Commit when you&apos;re happy (git can undo it otherwise).
      </p>
      <div className = "flex flex-wrap gap-3 justify-center">
        {done.action !== 'deleted' && (
          <>
            <Link href = {`/projects/${done.project.slug}`} className = "bg-accent-default text-black font-medium rounded px-4 py-2">View project page</Link>
            <button onClick = {() => start_edit(done.project.slug)} className = "border border-white/20 rounded px-4 py-2">Keep editing</button>
          </>
        )}
        <button onClick = {start_new} className = "border border-white/20 rounded px-4 py-2">New project</button>
      </div>
    </div>
  );

  return (
    <div className = "container mx-auto py-10">
      <div className = "mb-8">
        <Link href = "/projects" className = "text-sm text-white/50 hover:text-white inline-flex items-center gap-2">
          <FaArrowLeft /> Projects
        </Link>
        <h1 className = "text-3xl font-bold mt-2">{editing_slug && !done ? `Edit: ${form.title || editing_slug}` : 'Project editor'}</h1>
        <p className = "text-white/50 text-sm">Dev mode only. Saving writes straight into the repo.</p>
      </div>

      <div className = "grid xl:grid-cols-[220px_1fr_360px] gap-8 items-start">
        {project_list}

        {is_loading ? (
          <p className = "text-white/50 py-16 text-center">Loading project…</p>
        ) : done ? done_screen : (
          <form onSubmit = {handle_submit} className = "flex flex-col gap-6 min-w-0">
            <Section title = "Basics">
              <Field label = "Category group" hint = "tab it shows under on /projects">
                <select value = {form.group} onChange = {update_field('group')} className = {INPUT_CLASS}>
                  {groups.map((group) => (
                    <option key = {group.name} value = {group.name} className = "bg-[#1a1a1f]">{group.name} ({group.projects.length})</option>
                  ))}
                </select>
              </Field>
              <div className = "grid md:grid-cols-2 gap-4">
                {text_input('title', 'Title *')}
                <Field label = "Slug *" hint = {editing_slug ? 'fixed while editing' : slug_taken ? 'already taken!' : `/projects/${form.slug || '...'}`}>
                  <input value = {form.slug} onChange = {handle_slug_change} disabled = {Boolean(editing_slug)} className = {`${INPUT_CLASS} ${slug_taken ? 'border-red-500' : ''}`} />
                </Field>
              </div>
              {text_area('description', 'Short description *', 'shown on cards and at the top of the page', 3)}
            </Section>

            <Section title = "Images *">
              <p className = "text-xs text-white/50">First image is the cover. New images are saved as .webp, max 1600px wide.</p>
              {images.length > 0 && (
                <ul className = "grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {images.map((image, i) => (
                    <li key = {image.url || `${image.file.name}-${image.file.lastModified}-${i}`} className = {`relative rounded-lg overflow-hidden border ${i === 0 ? 'border-accent-default' : 'border-white/10'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src = {previews[i]} alt = "" className = "w-full aspect-video object-cover" />
                      {i === 0 && <span className = "absolute top-2 left-2 bg-accent-default text-black text-xs font-semibold rounded px-2 py-0.5">Cover</span>}
                      {image.file && <span className = "absolute top-2 right-2 bg-black/70 text-xs rounded px-2 py-0.5">new</span>}
                      <div className = "flex items-center justify-between gap-1 p-2 bg-black/60 text-xs">
                        <span className = "truncate text-white/60">{image.file ? image.file.name : image.url.split('/').pop()}</span>
                        <span className = "flex gap-1 shrink-0">
                          {i !== 0 && <button type = "button" title = "Make cover" onClick = {() => move_image(i, 0)} className = "p-1 hover:text-accent-default"><FaStar /></button>}
                          <button type = "button" title = "Move earlier" onClick = {() => move_image(i, i - 1)} disabled = {i === 0} className = "p-1 hover:text-accent-default disabled:opacity-30"><FaArrowUp /></button>
                          <button type = "button" title = "Move later" onClick = {() => move_image(i, i + 1)} disabled = {i === images.length - 1} className = "p-1 hover:text-accent-default disabled:opacity-30"><FaArrowDown /></button>
                          <button type = "button" title = "Remove" onClick = {() => remove_image(i)} className = "p-1 hover:text-red-400"><FaTimes /></button>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <label className = "border-2 border-dashed border-white/15 hover:border-accent-default rounded-lg p-6 text-center text-sm text-white/60 cursor-pointer">
                Click to add images
                <input type = "file" accept = "image/*" multiple onChange = {add_images} className = "hidden" />
              </label>
            </Section>

            <Section title = "Details">
              {text_input('technologies', 'Technologies', { hint: 'comma separated', placeholder: 'C, SDL2, Make' })}
              <div className = "grid md:grid-cols-3 gap-4">
                {text_input('year', 'Year', { placeholder: '2025' })}
                {text_input('status', 'Status')}
                {text_input('category', 'Type label', { placeholder: 'Arcade Game' })}
              </div>
              <div className = "grid md:grid-cols-2 gap-4">
                {text_input('platform', 'Platform', { placeholder: 'Web Browser' })}
                {text_input('license', 'License')}
              </div>
            </Section>

            <Section title = "Links">
              <div className = "grid md:grid-cols-2 gap-4">
                {text_input('github', 'GitHub', { type: 'url' })}
                {text_input('play_game', 'Play game / live site URL', { type: 'url', hint: 'button reads "Play Game" in game groups, "Open Project" in the rest' })}
                {text_input('download', 'Download', { type: 'url' })}
                {text_input('gamebanana', 'GameBanana', { type: 'url' })}
              </div>
              <div className = "grid md:grid-cols-[1fr_180px] gap-4">
                {text_input('embed', 'Playable embed URL', { type: 'url', hint: 'web build shown as "Play in browser" on the project page (https; GitHub Pages works)' })}
                {text_input('embed_size', 'Game size', { hint: 'only if it never resizes', placeholder: '1920x1100' })}
              </div>
              {text_input('video_demo', 'Video demo', { type: 'url', hint: 'YouTube link or video file URL' })}
            </Section>

            <Section title = "Content">
              {text_area('features', 'Features', 'one per line', 4)}
              {text_area('gameplay_description', 'Gameplay description', '', 2)}
              <div className = "grid md:grid-cols-2 gap-4">
                {text_area('mechanics', 'Gameplay mechanics', 'one per line')}
                {text_area('objectives', 'Gameplay objectives', 'one per line')}
                {text_area('how_to_play', 'How to play / controls', 'one per line')}
                {text_area('requirements', 'Requirements', 'one per line')}
              </div>
              <div className = "grid md:grid-cols-3 gap-4">
                {text_input('downloads', 'Downloads stat')}
                {text_input('views', 'Views stat')}
                {text_input('likes', 'Likes stat')}
              </div>
              {editing_slug && <p className = "text-xs text-white/40">Fields this form doesn&apos;t show (full description, achievements, technical details…) are kept as they are.</p>}
            </Section>

            {problems.length > 0 && (
              <ul className = "border border-red-500/40 bg-red-500/10 rounded-lg p-4 text-sm text-red-300 list-disc pl-8">
                {problems.map((problem) => <li key = {problem}>{problem}</li>)}
              </ul>
            )}

            <div className = "flex flex-wrap gap-3">
              <button
                type = "submit"
                disabled = {is_busy}
                className = "flex-1 bg-accent-default text-black font-semibold rounded-lg px-6 py-3 disabled:opacity-50"
              >
                {is_busy ? 'Working...' : editing_slug ? 'Save changes' : 'Add project'}
              </button>
              {editing_slug && !confirm_delete && (
                <button type = "button" onClick = {() => set_confirm_delete(true)} className = "flex items-center gap-2 border border-red-500/50 text-red-300 rounded-lg px-4 py-3 hover:bg-red-500/10">
                  <FaTrash /> Delete
                </button>
              )}
              {editing_slug && confirm_delete && (
                <span className = "flex items-center gap-2 text-sm text-red-300">
                  Delete project and its images?
                  <button type = "button" onClick = {handle_delete} disabled = {is_busy} className = "bg-red-500 text-white rounded px-3 py-2">Yes, delete</button>
                  <button type = "button" onClick = {() => set_confirm_delete(false)} className = "border border-white/20 rounded px-3 py-2">Cancel</button>
                </span>
              )}
            </div>
          </form>
        )}

        {/* live preview, built from the same entry the API will write */}
        {!done && !is_loading && (
          <aside className = "xl:sticky xl:top-8 flex flex-col gap-4">
            <h2 className = "text-sm font-semibold text-white/60 uppercase tracking-wide">Preview</h2>
            <div className = "border border-white/10 rounded-xl overflow-hidden bg-white/5">
              {preview_project.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src = {preview_project.image} alt = "" className = "w-full aspect-video object-cover" />
              ) : (
                <div className = "w-full aspect-video flex items-center justify-center text-white/30 text-sm">No cover yet</div>
              )}
              <div className = "p-5 flex flex-col gap-3">
                <div className = "flex items-start justify-between gap-2">
                  <h3 className = "text-xl font-bold">{preview_project.title || 'Untitled project'}</h3>
                  {preview_project.year && <span className = "text-xs text-white/50 shrink-0">{preview_project.year}</span>}
                </div>
                <p className = "text-sm text-white/60">{preview_project.description || 'Short description goes here.'}</p>
                {preview_project.technologies && (
                  <div className = "flex flex-wrap gap-2">
                    {preview_project.technologies.map((tech) => (
                      <span key = {tech} className = "text-xs bg-accent-default/10 text-accent-default rounded px-2 py-1">{tech}</span>
                    ))}
                  </div>
                )}
                <div className = "flex gap-3 text-white/60 text-lg">
                  {preview_project.links?.github && <FaGithub title = "GitHub" />}
                  {preview_project.links?.playGame && <FaPlay title = "Play" />}
                  {preview_project.links?.download && <FaDownload title = "Download" />}
                  {preview_project.embed && <FaGamepad title = "Playable in browser" className = "text-accent-default" />}
                </div>
                {preview_project.features && (
                  <ul className = "text-sm text-white/60 list-disc pl-5">
                    {preview_project.features.map((feature) => <li key = {feature}>{feature}</li>)}
                  </ul>
                )}
              </div>
            </div>
            <p className = "text-xs text-white/40">{images.length} image(s)</p>
          </aside>
        )}
      </div>
    </div>
  );
};

export default ProjectsEditorPage;
