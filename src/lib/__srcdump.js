// Temporary: a readable copy of the app's source for the performance work. Removed in the next build.
const src = import.meta.glob('/src/**/*.{js,jsx,ts,css}', { query: '?raw', import: 'default', eager: true });
const pub = import.meta.glob('/public/*.js', { query: '?raw', import: 'default', eager: true });
const root = import.meta.glob(['/index.html', '/tailwind.config.js', '/postcss.config.js', '/jsconfig.json', '/components.json'], { query: '?raw', import: 'default', eager: true });
export default { ...src, ...pub, ...root };
