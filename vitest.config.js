import { defineConfig } from 'vitest/config';

// Deliberately NOT vite.config.js. That config loads .env, mutates process.env
// and registers dev-server middleware for the api/ routes; none of it belongs in
// a unit-test run, and all of it fails noisily without secrets present.
export default defineConfig({
  // The app is built with @vitejs/plugin-react (automatic JSX runtime); this
  // config does not load that plugin, so tell esbuild the same, or a .jsx
  // component imported by a test needs `React` in scope.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    // src/lib/supabase.js calls createClient() at import time and throws without
    // a URL, so every test importing a service needed a real .env to exist. Unit
    // tests must not depend on local secrets (and must never reach a real
    // project): these are inert placeholders nothing ever connects to.
    env: {
      VITE_SUPABASE_URL: 'http://localhost:54321',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
    // api/ is included as well as src/: the serverless handlers hold the
    // recipient validation and the header-injection guards, which are exactly
    // the parts worth a unit test. They import lazily (supabaseAdmin() is only
    // called inside a request), so importing a handler here starts nothing.
    include: ['src/**/*.test.{js,jsx,ts,tsx}', 'api/**/*.test.{js,ts}'],
  },
});
