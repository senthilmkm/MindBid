import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@engine': path.resolve(__dirname, '../src/engine'),
      '@themes': path.resolve(__dirname, '../src/theme/themes.ts'),
    },
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../docs/play'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020',
  },
});
