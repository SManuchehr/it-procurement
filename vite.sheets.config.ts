import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The script for Google Sheets as one text: public/hr-sheets.txt. Apps Script sees only plain functions, hence the last lines.
const FN = { onOpen: 'menu()', onEdit: 'edit(e)', navtechConnect: 'connect(NAVTECH)', navtechAll: 'all(NAVTECH)', navtechRow: 'row(NAVTECH)', navtechRefresh: 'refresh(NAVTECH)', navtechOff: 'off()', navtechTick: 'tick(NAVTECH)' };
const HEAD = '// NavTech: заявки на оборудование из таблицы HR. Вставьте этот текст в Apps Script целиком.\nvar NAVTECH = /*CFG*/null;\n', FOOT = '\n' + Object.entries(FN).map(([k, v]) => `function ${k}(e) { return NT.${v}; }`).join('\n') + '\n';
const none = fileURLToPath(new URL('./src/sheets/none.ts', import.meta.url));
export default defineConfig({
  publicDir: false,
  plugins: [{ name: 'apps-script', enforce: 'post', generateBundle(_o, b) { for (const c of Object.values(b)) if (c.type === 'chunk') c.code = HEAD + c.code + FOOT; } }],
  define: { 'process.env.NODE_ENV': '"production"' },
  resolve: { alias: { pizzip: none, react: none, docxtemplater: none } },
  build: {
    outDir: 'public', emptyOutDir: false, target: 'es2019', minify: 'esbuild',
    lib: { entry: 'src/sheets/main.ts', name: 'NT', formats: ['iife'], fileName: () => 'hr-sheets.txt' },
  },
});
