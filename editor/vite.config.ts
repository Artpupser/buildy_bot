import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/ui/',
  build: {
    outDir: fileURLToPath(new URL('../dist/editor-ui/', import.meta.url)),
    emptyOutDir: true,
    rolldownOptions: {
      onLog(level, log, handler) {
        if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.message.includes('"use client"') && log.id?.includes('@mantine')) return;
        handler(level, log);
      },
      output: { codeSplitting: { groups: [
        { name: 'react', test: /[\/]node_modules[\/](?:react|react-dom|scheduler)[\/]/ },
        { name: 'mantine', test: /[\/]node_modules[\/]@mantine[\/]/ },
      ] } },
    },
  },
});
