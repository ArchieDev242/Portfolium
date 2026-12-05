// games get "Play" wording, everything else (web apps, sites, tools) gets "Open" wording;
// decided by the project's group in data/projects.js
import { projectsData as projects_data } from '@/data/projects';

export const GAME_GROUPS = ['Game Development', 'Game Modding'];

export const is_game_group = (group_name) => GAME_GROUPS.includes(group_name);

export const is_game_project = (slug) => projects_data.categories.some(
  (category) => is_game_group(category.name) && category.projects.some((project) => project.slug === slug)
);

// labels for the live link (links.playGame) and the in-page embed
export const project_link_text = (is_game) => (is_game
  ? { open: 'Play Game', here: 'Play here', section: 'Play in browser', cover: 'Play in browser', cover_hint: 'Runs right here, nothing to install' }
  : { open: 'Open Project', here: 'Try it here', section: 'Try it in browser', cover: 'Open in browser', cover_hint: 'Runs right here, nothing to install' });
