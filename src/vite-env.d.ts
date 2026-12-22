/// <reference types="vite/client" />

/** html-docx-js is loaded as a plain script (public/vendor/html-docx.js): it uses `with`, which bundlers reject. */
interface Window { htmlDocx?: { asBlob: (html: string, opts?: { margins?: Record<string, number>; orientation?: string }) => Blob } }
