declare const process: { env: Record<string, string | undefined> };

import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * SINGLE_FILE=1 inlines the JS and CSS into index.html, so the whole app is one
 * file that can be uploaded anywhere (and still works offline from a file:// path).
 */
function singleFile(): Plugin {
  return {
    name: 'rb-single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlKey = Object.keys(bundle).find(
        (key) => key.endsWith('.html') && bundle[key].type === 'asset',
      );
      if (!htmlKey) return;
      const htmlAsset = bundle[htmlKey];
      if (htmlAsset.type !== 'asset') return;
      let html = String(htmlAsset.source);

      for (const key of Object.keys(bundle)) {
        const item = bundle[key];
        if (item.type === 'chunk' && item.isEntry) {
          const pattern = new RegExp(
            `<script[^>]*src="[^"]*${escapeRegExp(item.fileName)}"[^>]*></script>`,
          );
          const inline = `<script type="module">${item.code.replace(/<\/script>/g, '<\\/script>')}</script>`;
          html = html.replace(pattern, () => inline);
          delete bundle[key];
        }
        if (item.type === 'asset' && item.fileName.endsWith('.css')) {
          const pattern = new RegExp(`<link[^>]*href="[^"]*${escapeRegExp(item.fileName)}"[^>]*>`);
          const style = `<style>${String(item.source)}</style>`;
          html = html.replace(pattern, () => style);
          delete bundle[key];
        }
      }
      htmlAsset.source = html;
    },
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default defineConfig({
  base: './',
  plugins: [react(), ...(process.env.SINGLE_FILE ? [singleFile()] : [])],
  build: {
    target: 'es2020',
    outDir: process.env.SINGLE_FILE ? 'dist-single' : 'dist',
    assetsInlineLimit: process.env.SINGLE_FILE ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: process.env.SINGLE_FILE
        ? { inlineDynamicImports: true, manualChunks: undefined }
        : undefined,
    },
  },
});
