// Baut dist/app.js, data/katalog.js und die Einzeldatei dist/Raumplaner.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
// Inwerk-Katalog + coneon-Katalog zusammenführen, Lieferant und Hersteller setzen
const inwerk = JSON.parse(readFileSync('data/katalog.json', 'utf8'));
const coneon = JSON.parse(readFileSync('data/coneon.json', 'utf8'));
const MARKEN = ['C+P', 'Geramöbel', 'Cascando', 'Waldmann', 'Girsberger', 'Berlin Acoustics', 'WEYEL', 'Caimi', 'Bisley', 'Novus',
  'Dauphin', 'Artemide', 'Züco', 'Sitland', 'Bose', 'Glamox', 'BuzziSpace'];
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const p of inwerk.produkte) {
  p.lieferant = 'Inwerk';
  p.hersteller = /\bMAUL/.test(p.name) ? 'MAUL' : (MARKEN.find(m => new RegExp('(^|[^\\wäöü])' + esc(m) + '($|[^\\wäöü])').test(p.name)) || 'Inwerk');
}
const gesamt = {
  stand: inwerk.stand,
  lieferanten: {
    Inwerk: { stand: inwerk.stand, url: 'https://www.inwerk-bueromoebel.de', anzahl: inwerk.produkte.length },
    coneon: { stand: coneon.stand, url: 'https://www.coneon.de', anzahl: coneon.produkte.length },
  },
  produkte: [...inwerk.produkte, ...coneon.produkte],
};
writeFileSync('data/katalog.js', 'window.INWERK_KATALOG = ' + JSON.stringify(gesamt) + ';\n');
await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, outfile: 'dist/app.js', target: 'es2020', legalComments: 'none' });

const html = readFileSync('index.html', 'utf8');
const inline = s => s.replace(/<\/script/gi, '<\\/script');
const einzel = html
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${readFileSync('styles.css', 'utf8')}</style>`)
  .replace('<script src="data/katalog.js"></script>', () => `<script>${inline(readFileSync('data/katalog.js', 'utf8'))}</script>`)
  .replace('<script src="dist/app.js"></script>', () => `<script>${inline(readFileSync('dist/app.js', 'utf8'))}</script>`);
writeFileSync('dist/Raumplaner.html', einzel);
console.log('ok', (einzel.length / 1024).toFixed(0) + ' KB');
