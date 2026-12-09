import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'vitral-bundle-autocontido',
      transformIndexHtml(html) {
        return html.replace(/\s+crossorigin(?:="[^"]*")?/gi, '');
      },
      closeBundle() {
        const distDir = resolve(process.cwd(), 'dist');
        const indexPath = join(distDir, 'index.html');
        const assetsDir = join(distDir, 'assets');
        if (!existsSync(indexPath) || !existsSync(assetsDir)) return;
        let html = readFileSync(indexPath, 'utf8');
        const arquivos = readdirSync(assetsDir);
        const cssArq = arquivos.find(a => a.endsWith('.css'));
        const jsArq = arquivos.find(a => a.endsWith('.js'));
        if (cssArq) {
          const css = readFileSync(join(assetsDir, cssArq), 'utf8');
          html = html.replace(/<link[^>]+href="[^"]*\.css"[^>]*>/i, () => `<style>${css}</style>`);
        }
        if (jsArq) {
          const js = readFileSync(join(assetsDir, jsArq), 'utf8').replace(/<\/script>/gi, '<\\/script>');
          html = html.replace(
            /<script[^>]+type="module"[^>]+src="[^"]*\.js"[^>]*><\/script>/i,
            () => `<script type="module">${js}</script>`,
          );
        }
        writeFileSync(indexPath, html, 'utf8');
      },
    },
  ],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:5200',
      '/eventos': 'http://127.0.0.1:5200',
      '/health': 'http://127.0.0.1:5200',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
