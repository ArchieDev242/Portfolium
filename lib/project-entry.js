// turns the dev project editor form into a data/projects.js entry and back;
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
  embed: '',
  embed_size: '',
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

// entry keys the form owns; anything else in an entry (fullDescription, achievements, ...) is left alone
const MANAGED_KEYS = ['title', 'description', 'image', 'additionalImages', 'embed', 'embedSize', 'videoDemo', 'technologies', 'slug', 'year', 'status', 'category', 'platform', 'license', 'features'];
const MANAGED_NESTED_KEYS = {
  links: ['github', 'playGame', 'download', 'gamebanana'],
  gameplay: ['description', 'mechanics', 'objectives'],
  instructions: ['gameplay', 'requirements'],
  stats: ['downloads', 'views', 'likes']
};

export const slugify = (text) => String(text || '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

const split_list = (text, separator) => String(text || '').split(separator).map((t) => t.trim()).filter(Boolean);
const split_lines = (text) => split_list(text, '\n');
const clean = (text) => String(text ?? '').trim();
const join_lines = (list) => (Array.isArray(list) ? list.join('\n') : '');

// "1920x1100" <-> { width: 1920, height: 1100 }: canvas size of a web build that doesn't resize itself
const EMBED_SIZE_PATTERN = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i;
const parse_embed_size = (text) => {
  const match = EMBED_SIZE_PATTERN.exec(String(text || ''));
  return match ? { width: Number(match[1]), height: Number(match[2]) } : '';
};
const format_embed_size = (size) => (size?.width && size?.height ? `${size.width}x${size.height}` : '');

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

// cover.webp, 01.webp, 02.webp ... for a new project's images, in order
export const image_file_name = (index) => (index === 0 ? 'cover.webp' : `${String(index).padStart(2, '0')}.webp`);

// image_urls: final image URLs in order, the first one is the cover
export const build_project = (form, image_urls = []) => {
  const [cover, ...additional] = image_urls;

  return prune({
    title: clean(form.title),
    description: clean(form.description),
    image: cover || '',
    additionalImages: additional,
    embed: clean(form.embed),
    embedSize: clean(form.embed) ? parse_embed_size(form.embed_size) : '',
    videoDemo: clean(form.video_demo),
    technologies: split_list(form.technologies, ','),
    slug: clean(form.slug),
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
  }) || {};
};

// the opposite of build_project: fills the form from an existing entry
export const project_to_form = (project, group) => ({
  ...EMPTY_PROJECT_FORM,
  group,
  title: clean(project.title),
  slug: clean(project.slug),
  description: clean(project.description),
  technologies: (project.technologies || []).join(', '),
  year: clean(project.year),
  status: clean(project.status),
  category: clean(project.category),
  platform: clean(project.platform),
  license: clean(project.license),
  github: clean(project.links?.github),
  play_game: clean(project.links?.playGame),
  download: clean(project.links?.download),
  gamebanana: clean(project.links?.gamebanana),
  embed: clean(project.embed),
  embed_size: format_embed_size(project.embedSize),
  video_demo: clean(project.videoDemo),
  features: join_lines(project.features),
  how_to_play: join_lines(project.instructions?.gameplay),
  requirements: join_lines(project.instructions?.requirements),
  gameplay_description: clean(project.gameplay?.description),
  mechanics: join_lines(project.gameplay?.mechanics),
  objectives: join_lines(project.gameplay?.objectives),
  downloads: clean(project.stats?.downloads),
  views: clean(project.stats?.views),
  likes: clean(project.stats?.likes)
});

export const project_images = (project) => [project.image, ...(project.additionalImages || [])].filter(Boolean);

// a number like stats.likes: 5 comes back from the form as "5"; keep the original type when unchanged
const keep_original_type = (original, value) => (
  typeof original === 'number' && String(original) === value ? original : value
);

// replaces `managed` keys of `original` with the ones in `built`, keeping key order and every other key
const merge_level = (original, built, managed, nested = {}) => {
  const result = {};
  const keys = [...Object.keys(original), ...Object.keys(built).filter((key) => !(key in original))];

  for(const key of keys)
  {
    if(nested[key])
    {
      const merged = merge_level(original[key] || {}, built[key] || {}, nested[key]);
      if(Object.keys(merged).length) result[key] = merged;
    }
    else if(managed.includes(key))
    {
      if(key in built) result[key] = keep_original_type(original[key], built[key]);
      // an already-empty value ([] or "") stays as written, so saving without changes leaves no diff
      else if(key in original && prune(original[key]) === undefined) result[key] = original[key];
    }
    else
    {
      result[key] = original[key];
    }
  }

  return result;
};

export const merge_project = (original, built) => merge_level(original, built, MANAGED_KEYS, MANAGED_NESTED_KEYS);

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
  if(clean(form.embed) && !/^https:\/\//.test(clean(form.embed))) problems.push('Playable embed URL must start with https://');
  if(clean(form.embed_size) && !EMBED_SIZE_PATTERN.test(form.embed_size)) problems.push('Game size must look like 1920x1100.');

  return problems;
};
