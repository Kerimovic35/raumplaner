// Baut dist/app.js, data/katalog.js und die Einzeldatei dist/Raumplaner.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
const katalog = readFileSync('data/katalog.json', 'utf8');
writeFileSync('data/katalog.js', 'window.INWERK_KATALOG = ' + JSON.stringify(JSON.parse(katalog)) + ';\n');
await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, outfile: 'dist/app.js', target: 'es2020', legalComments: 'none' });

const html = readFileSync('index.html', 'utf8');
const inline = s => s.replace(/<\/script/gi, '<\\/script');
const einzel = html
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${readFileSync('styles.css', 'utf8')}</style>`)
  .replace('<script src="data/katalog.js"></script>', () => `<script>${inline(readFileSync('data/katalog.js', 'utf8'))}</script>`)
  .replace('<script src="dist/app.js"></script>', () => `<script>${inline(readFileSync('dist/app.js', 'utf8'))}</script>`);
writeFileSync('dist/Raumplaner.html', einzel);
console.log('ok', (einzel.length / 1024).toFixed(0) + ' KB');
