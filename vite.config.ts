import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base: works at smanuchehr.github.io/it-procurement/ and locally.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: { rollupOptions: { output: { manualChunks: { firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'], docx: ['pizzip', 'docxtemplater'], react: ['react', 'react-dom'] } } } },
  server: { port: 5180 },
  preview: { port: 5180 },
});
