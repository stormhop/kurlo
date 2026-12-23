import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte({
    dynamicCompileOptions: ({ filename }) => filename.endsWith('/stores/app.svelte.ts') ? { generate: 'client' } : undefined,
  })],
  resolve: { conditions: ['browser'] },
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: ['src/tests/guards/**'] } },
      { extends: true, test: { name: 'guards', include: ['src/tests/guards/*.test.ts'] } },
    ],
  },
});
