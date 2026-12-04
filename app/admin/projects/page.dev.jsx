"use client";

// dev-only project editor: exists only under `npm run dev` (see pageExtensions in next.config.mjs)
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FaArrowLeft, FaArrowUp, FaArrowDown, FaTimes, FaStar, FaGithub, FaPlay, FaDownload, FaCheck } from 'react-icons/fa';
import { EMPTY_PROJECT_FORM, slugify, build_project, validate_project_form } from '@/lib/project-entry';

const API_URL = `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/api/dev/projects`;
const INPUT_CLASS = 'bg-white/5 border border-white/10 rounded px-3 py-2 w-full focus:outline-none focus:border-accent-default';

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

const ProjectsEditorPage = () => {
  const [form, set_form] = useState(EMPTY_PROJECT_FORM);
  const [slug_touched, set_slug_touched] = useState(false);
  const [images, set_images] = useState([]);
  const [groups, set_groups] = useState([]);
  const [taken_slugs, set_taken_slugs] = useState([]);
  const [problems, set_problems] = useState([]);
  const [is_saving, set_is_saving] = useState(false);
  const [saved, set_saved] = useState(null);

  const load_projects = async () => {
    try
    {
      const response = await fetch(API_URL);
      const data = await response.json();
      if(!response.ok) throw new Error(data.problems?.join(' ') || 'Could not load projects');

      set_groups(data.groups);
      set_taken_slugs(data.slugs);
      set_form((prev) => ({ ...prev, group: prev.group || data.groups[0]?.name || '' }));
    }
    catch(err)
    {
      set_problems([err.message]);
    }
  };

  useEffect(() => { load_projects(); }, []);

  // object URLs for thumbnails; freed when the image list changes
  const previews = useMemo(() => images.map((file) => URL.createObjectURL(file)), [images]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const preview_project = build_project(form, images.length, (slug, name) => previews[name === 'cover.webp' ? 0 : Number(name.slice(0, 2))]);
  const slug_taken = taken_slugs.includes(form.slug);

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
    set_images((prev) => [...prev, ...picked]);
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

  const reset = () => {
    set_form({ ...EMPTY_PROJECT_FORM, group: form.group });
    set_slug_touched(false);
    set_images([]);
    set_problems([]);
    set_saved(null);
  };

  const handle_submit = async (e) => {
    e.preventDefault();

    const found = validate_project_form(form, images.length, taken_slugs);
    set_problems(found);
    if(found.length) return;

    set_is_saving(true);
    try
    {
      const body = new FormData();
      body.append('project', JSON.stringify(form));
      images.forEach((file) => body.append('images', file));

      const response = await fetch(API_URL, { method: 'POST', body });
      const data = await response.json();
      if(!data.ok)
      {
        set_problems(data.problems || ['Saving failed.']);
        return;
      }

      set_saved(data.project);
      set_taken_slugs((prev) => [...prev, data.project.slug]);
    }
    catch(err)
    {
      set_problems([`Saving failed: ${err.message}`]);
    }
    finally
    {
      set_is_saving(false);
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

  if(saved)
  {
    return (
      <div className = "container mx-auto max-w-xl py-16 flex flex-col items-center gap-6 text-center">
        <FaCheck className = "text-5xl text-accent-default" />
        <h1 className = "text-3xl font-bold">&ldquo;{saved.title}&rdquo; added</h1>
        <p className = "text-white/60">
          Images saved to <code className = "text-accent-default">public/projects/{saved.slug}/</code> and the entry added to{' '}
          <code className = "text-accent-default">data/projects.js</code>. Commit both when you&apos;re happy with it.
        </p>
        <div className = "flex flex-wrap gap-3 justify-center">
          <Link href = {`/projects/${saved.slug}`} className = "bg-accent-default text-black font-medium rounded px-4 py-2">View project page</Link>
          <Link href = "/projects" className = "border border-white/20 rounded px-4 py-2">All projects</Link>
          <button onClick = {reset} className = "border border-white/20 rounded px-4 py-2">Add another</button>
        </div>
      </div>
    );
  }

  return (
    <div className = "container mx-auto py-10">
      <div className = "flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <Link href = "/projects" className = "text-sm text-white/50 hover:text-white inline-flex items-center gap-2">
            <FaArrowLeft /> Projects
          </Link>
          <h1 className = "text-3xl font-bold mt-2">New project</h1>
          <p className = "text-white/50 text-sm">Dev mode only. Saving writes the images and the entry straight into the repo.</p>
        </div>
      </div>

      <div className = "grid xl:grid-cols-[1fr_380px] gap-8 items-start">
        <form onSubmit = {handle_submit} className = "flex flex-col gap-6">
          <Section title = "Basics">
            <Field label = "Category group" hint = "tab it shows under on /projects">
              <select value = {form.group} onChange = {update_field('group')} className = {INPUT_CLASS}>
                {groups.map((group) => (
                  <option key = {group.name} value = {group.name} className = "bg-[#1a1a1f]">{group.name} ({group.count})</option>
                ))}
              </select>
            </Field>
            <div className = "grid md:grid-cols-2 gap-4">
              {text_input('title', 'Title *')}
              <Field label = "Slug *" hint = {slug_taken ? 'already taken!' : `/projects/${form.slug || '...'}`}>
                <input value = {form.slug} onChange = {handle_slug_change} className = {`${INPUT_CLASS} ${slug_taken ? 'border-red-500' : ''}`} />
              </Field>
            </div>
            {text_area('description', 'Short description *', 'shown on cards and at the top of the page', 3)}
          </Section>

          <Section title = "Images *">
            <p className = "text-xs text-white/50">First image is the cover. Saved as .webp, max 1600px wide.</p>
            {images.length > 0 && (
              <ul className = "grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                {images.map((file, i) => (
                  <li key = {`${file.name}-${i}`} className = {`relative rounded-lg overflow-hidden border ${i === 0 ? 'border-accent-default' : 'border-white/10'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src = {previews[i]} alt = {file.name} className = "w-full aspect-video object-cover" />
                    {i === 0 && <span className = "absolute top-2 left-2 bg-accent-default text-black text-xs font-semibold rounded px-2 py-0.5">Cover</span>}
                    <div className = "flex items-center justify-between gap-1 p-2 bg-black/60 text-xs">
                      <span className = "truncate text-white/60">{file.name}</span>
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
              {text_input('play_game', 'Play / live demo', { type: 'url' })}
              {text_input('download', 'Download', { type: 'url' })}
              {text_input('gamebanana', 'GameBanana', { type: 'url' })}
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
          </Section>

          {problems.length > 0 && (
            <ul className = "border border-red-500/40 bg-red-500/10 rounded-lg p-4 text-sm text-red-300 list-disc pl-8">
              {problems.map((problem) => <li key = {problem}>{problem}</li>)}
            </ul>
          )}

          <button
            type = "submit"
            disabled = {is_saving}
            className = "bg-accent-default text-black font-semibold rounded-lg px-6 py-3 disabled:opacity-50"
          >
            {is_saving ? 'Saving...' : 'Save project'}
          </button>
        </form>

        {/* live preview, built from the same entry the API will write */}
        <aside className = "xl:sticky xl:top-8 flex flex-col gap-4">
          <h2 className = "text-sm font-semibold text-white/60 uppercase tracking-wide">Preview</h2>
          <div className = "border border-white/10 rounded-xl overflow-hidden bg-white/5">
            {preview_project?.image ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src = {preview_project.image} alt = "" className = "w-full aspect-video object-cover" />
            ) : (
              <div className = "w-full aspect-video flex items-center justify-center text-white/30 text-sm">No cover yet</div>
            )}
            <div className = "p-5 flex flex-col gap-3">
              <div className = "flex items-start justify-between gap-2">
                <h3 className = "text-xl font-bold">{preview_project?.title || 'Untitled project'}</h3>
                {preview_project?.year && <span className = "text-xs text-white/50 shrink-0">{preview_project.year}</span>}
              </div>
              <p className = "text-sm text-white/60">{preview_project?.description || 'Short description goes here.'}</p>
              {preview_project?.technologies && (
                <div className = "flex flex-wrap gap-2">
                  {preview_project.technologies.map((tech) => (
                    <span key = {tech} className = "text-xs bg-accent-default/10 text-accent-default rounded px-2 py-1">{tech}</span>
                  ))}
                </div>
              )}
              {preview_project?.links && (
                <div className = "flex gap-3 text-white/60 text-lg">
                  {preview_project.links.github && <FaGithub title = "GitHub" />}
                  {preview_project.links.playGame && <FaPlay title = "Play" />}
                  {preview_project.links.download && <FaDownload title = "Download" />}
                </div>
              )}
              {preview_project?.features && (
                <ul className = "text-sm text-white/60 list-disc pl-5">
                  {preview_project.features.map((feature) => <li key = {feature}>{feature}</li>)}
                </ul>
              )}
            </div>
          </div>
          <p className = "text-xs text-white/40">{images.length} image(s) · {Object.keys(preview_project || {}).length} fields filled</p>
        </aside>
      </div>
    </div>
  );
};

export default ProjectsEditorPage;
