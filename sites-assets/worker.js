// Static asset worker for the CanSat ground station.
// No server-side logic: every request is served from the built Vite output,
// with single-page-app fallback configured by the deploy manifest.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
