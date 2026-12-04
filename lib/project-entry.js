// turns the dev "new project" form into a data/projects.js entry;
// shared by the admin page preview and the dev-only API that writes the file

export const EMPTY_PROJECT_FORM = {
  group: '',
  title: '',
  slug: '',
  description: '',
  technologies: '',
  year: '',
  status: 'Completed',
  category: '',
  platform: '',
  license: 'Open Source',
  github: '',
  play_game: '',
  download: '',
  gamebanana: '',
  video_demo: '',
  features: '',
  how_to_play: '',
  requirements: '',
  gameplay_description: '',
  mechanics: '',
  objectives: '',
  downloads: '',
  views: '',
  likes: ''
};

export const slugify = (text) => text
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

const split_list = (text, separator) => String(text || '').split(separator).map((t) => t.trim()).filter(Boolean);
const split_lines = (text) => split_list(text, '\n');
const clean = (text) => String(text || '').trim();

// drops empty strings, empty arrays and empty objects so the entry only holds filled fields
const prune = (value) => {
  if(Array.isArray(value)) return value.length ? value : undefined;

  if(value && typeof value === 'object')
  {
    const entries = Object.entries(value)
      .map(([key, inner]) => [key, prune(inner)])
      .filter(([, inner]) => inner !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }

  return value === '' ? undefined : value;
};

// cover.webp, 01.webp, 02.webp ... in the order the images were picked
export const image_file_name = (index) => (index === 0 ? 'cover.webp' : `${String(index).padStart(2, '0')}.webp`);

// keys follow what the project page and the Win98 Projects window actually render
export const build_project = (form, image_count, image_url = (slug, name) => `/projects/${slug}/${name}`) => {
  const slug = clean(form.slug);
  const images = Array.from({ length: image_count }, (_, i) => image_url(slug, image_file_name(i)));
  const [cover, ...additional] = images;

  return prune({
    title: clean(form.title),
    description: clean(form.description),
    image: cover || '',
    additionalImages: additional,
    videoDemo: clean(form.video_demo),
    technologies: split_list(form.technologies, ','),
    slug,
    year: clean(form.year),
    status: clean(form.status),
    category: clean(form.category),
    platform: clean(form.platform),
    license: clean(form.license),
    links: {
      github: clean(form.github),
      playGame: clean(form.play_game),
      download: clean(form.download),
      gamebanana: clean(form.gamebanana)
    },
    features: split_lines(form.features),
    gameplay: {
      description: clean(form.gameplay_description),
      mechanics: split_lines(form.mechanics),
      objectives: split_lines(form.objectives)
    },
    instructions: {
      gameplay: split_lines(form.how_to_play),
      requirements: split_lines(form.requirements)
    },
    stats: {
      downloads: clean(form.downloads),
      views: clean(form.views),
      likes: clean(form.likes)
    }
  });
};

// returns a list of problems; empty means the form can be saved
export const validate_project_form = (form, image_count, taken_slugs = []) => {
  const problems = [];
  const slug = clean(form.slug);

  if(!clean(form.group)) problems.push('Pick a category group.');
  if(!clean(form.title)) problems.push('Title is required.');
  if(!clean(form.description)) problems.push('Short description is required.');
  if(!slug) problems.push('Slug is required.');
  else if(slug !== slugify(slug)) problems.push('Slug may only use a-z, 0-9 and dashes.');
  else if(taken_slugs.includes(slug)) problems.push(`Slug "${slug}" is already used by another project.`);
  if(image_count === 0) problems.push('Add at least one image: the first one becomes the cover.');

  return problems;
};
