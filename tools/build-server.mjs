// Bündelt den KI-Dienst (server/server.js + gemeinsame Vorgaben) zu server/dist/server.mjs
import { build } from 'esbuild';
await build({ entryPoints: ['server/server.js'], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: 'server/dist/server.mjs', legalComments: 'none' });
console.log('server/dist/server.mjs gebaut');
