import { getAllProjects as get_all_projects } from '@/data/projects';

// built at export time, so every project in data/projects.js lands in the sitemap automatically
export const dynamic = 'force-static';

const SITE_URL = 'https://archiedev242.github.io/Portfolium';

const PAGES = [
  { path: '', change_frequency: 'monthly', priority: 1.0 },
  { path: 'projects/', change_frequency: 'monthly', priority: 0.9 },
  { path: 'skills/', change_frequency: 'monthly', priority: 0.8 },
  { path: 'resume/', change_frequency: 'monthly', priority: 0.8 },
  { path: 'hire/', change_frequency: 'yearly', priority: 0.7 },
  { path: 'contact/', change_frequency: 'yearly', priority: 0.6 },
  { path: 'win98/', change_frequency: 'yearly', priority: 0.5 }
];

const sitemap = () => {
  const pages = PAGES.map(({ path, change_frequency, priority }) => ({
    url: `${SITE_URL}/${path}`,
    changeFrequency: change_frequency,
    priority
  }));

  const projects = get_all_projects().map((project) => ({
    url: `${SITE_URL}/projects/${project.slug}/`,
    changeFrequency: 'yearly',
    priority: 0.7
  }));

  return [...pages, ...projects];
};

export default sitemap;
