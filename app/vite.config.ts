import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Served on localhost so Ollama's default CORS allow-list (http://localhost:*) accepts the page.
export default defineConfig({
  server: { host: 'localhost', port: 5173, strictPort: true },
  preview: { host: 'localhost', port: 4173 },
  assetsInclude: ['**/*.yaml'],
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        coach: resolve(__dirname, 'coach.html'),
        how: resolve(__dirname, 'how.html'),
        settings: resolve(__dirname, 'settings.html'),
        report: resolve(__dirname, 'report.html'),
        history: resolve(__dirname, 'history.html'),
      },
    },
  },
});
