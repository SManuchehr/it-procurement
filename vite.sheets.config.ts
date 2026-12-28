import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Scripts for Google Apps Script, each as one text: public/hr-sheets.txt (table of HR) and, with --mode bot, public/tg-bot.txt (Telegram).
// Apps Script sees only plain functions, hence the last lines.
const HR = { entry: 'src/sheets/main.ts', name: 'NT', file: 'hr-sheets.txt', about: 'заявки на оборудование из таблицы HR', fn: { onOpen: 'menu()', onEdit: 'edit(e)', navtechConnect: 'connect(NAVTECH)', navtechAll: 'all(NAVTECH)', navtechRow: 'row(NAVTECH)', navtechRefresh: 'refresh(NAVTECH)', navtechOff: 'off()', navtechTick: 'tick(NAVTECH)' } };
const BOT = { entry: 'src/bot/main.ts', name: 'NB', file: 'tg-bot.txt', about: 'уведомления в Telegram', fn: { navtechBotStart: 'start(NAVTECH)', navtechBotTick: 'tick(NAVTECH)', navtechBotStop: 'stop()' } };
const none = fileURLToPath(new URL('./src/sheets/none.ts', import.meta.url));
export default defineConfig(({ mode }) => {
  const X = mode === 'bot' ? BOT : HR;
  const head = `// NavTech: ${X.about}. Вставьте этот текст в Apps Script целиком.\nvar NAVTECH = /*CFG*/null;\n`, foot = '\n' + Object.entries(X.fn).map(([k, v]) => `function ${k}(e) { return ${X.name}.${v}; }`).join('\n') + '\n';
  return {
    publicDir: false,
    plugins: [{ name: 'apps-script', enforce: 'post', generateBundle(_o, b) { for (const c of Object.values(b)) if (c.type === 'chunk') c.code = head + c.code + foot; } }],
    define: { 'process.env.NODE_ENV': '"production"' },
    resolve: { alias: { pizzip: none, react: none, docxtemplater: none } },
    build: {
      outDir: 'public', emptyOutDir: false, target: 'es2019', minify: 'esbuild',
      lib: { entry: X.entry, name: X.name, formats: ['iife'], fileName: () => X.file },
    },
  };
});
