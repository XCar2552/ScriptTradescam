// Build: bundle src/ -> single self-contained dist/index.html (เปิดไฟล์เดียวเล่นได้เลย)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const res = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none' });
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replace('<script>/*GAME*/</script>', () => `<script>${js}</script>`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
console.log('built dist/index.html', (html.length / 1024).toFixed(0) + ' KB');

// artifact variant: the claude.ai artifact host supplies its own <html>/<head>/<body> skeleton
const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>'))
  .replace(/<meta charset[^>]*>\s*/i, '').replace(/<meta name="viewport"[^>]*>\s*/i, '');
const body = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
const art = head.replace(':root{--ink', ':root{color-scheme:dark;--ink') + body;
writeFileSync('dist/artifact.html', art);
console.log('built dist/artifact.html');
