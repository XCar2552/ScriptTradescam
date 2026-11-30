// Build: bundle src/ -> dist/web/ (index.html + 2 asset packs). Works on any web host AND by double-clicking (file://),
// because every texture/model is embedded as a data: URI inside the two asset scripts.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'fs';
const OUT = 'dist/web';
const res = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none' });
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
mkdirSync(OUT, { recursive: true });
// asset packs
const pack = (dir, ext, mime, globalName, file) => {
  const o = {};
  for (const f of readdirSync(dir).filter(f => f.endsWith(ext)).sort()) o[f.slice(0, -ext.length)] = `data:${mime};base64,` + readFileSync(`${dir}/${f}`).toString('base64');
  writeFileSync(`${OUT}/${file}`, `window.${globalName}=${JSON.stringify(o)};`);
  return Object.keys(o).length;
};
const nt = pack('assets/tex', '.webp', 'image/webp', 'H44_TEX', 'h44-textures.js');
const nm = pack('assets/models', '.glb', 'model/gltf-binary', 'H44_MODELS', 'h44-models.js');
const packs = '<script src="h44-textures.js"></script><script src="h44-models.js"></script>';
const html = readFileSync('src/index.html', 'utf8').replace('<script>/*GAME*/</script>', () => `${packs}<script>${js}</script>`);
writeFileSync(`${OUT}/index.html`, html);
// artifact variant: the claude.ai host supplies its own <html>/<head>/<body>
const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>')).replace(/<meta charset[^>]*>\s*/i, '').replace(/<meta name="viewport"[^>]*>\s*/i, '');
const body = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
writeFileSync(`${OUT}/artifact.html`, head + body);
if (existsSync('dist/index.html')) rmSync('dist/index.html');
if (existsSync('dist/artifact.html')) rmSync('dist/artifact.html');
const kb = (f) => (readFileSync(`${OUT}/${f}`).length / 1024 / 1024).toFixed(1) + ' MB';
console.log(`built ${OUT}/index.html ${kb('index.html')} | textures ${nt} ${kb('h44-textures.js')} | models ${nm} ${kb('h44-models.js')}`);
