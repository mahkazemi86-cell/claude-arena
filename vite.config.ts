import { defineConfig } from 'vite';

// Relative base ('./') so the same build works on GitHub Pages project sites,
// locally, and in the Arena live preview proxy.
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
});
