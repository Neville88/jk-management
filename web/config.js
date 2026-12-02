// Where the private API lives. The GitHub Pages build rewrites this file
// (see tools/build-pages.js):
//   - with JK_API_BASE set: { mode: 'server', apiBase: 'https://...workers.dev' }
//   - without it:           { mode: 'demo' }  -> fictional in-browser demo
// The local dev server serves its own version of this file.
window.JK_CONFIG = { mode: 'demo' };
