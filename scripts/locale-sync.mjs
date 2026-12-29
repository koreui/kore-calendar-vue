/**
 * Los textos salen de lang/ de kore-calendar, y los que solo tiene la versión Vue, de
 * src/locale/propios.json. Necesita PHP.
 *
 *   node scripts/locale-sync.mjs           genera src/locale/{es,en}.ts
 *   node scripts/locale-sync.mjs --check   falla si lo generado difiere
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ruta = (r) => fileURLToPath(new URL(r, import.meta.url));
const original = ruta('../../kore-calendar');

if (!existsSync(original)) {
    console.log('locale-sync: kore-calendar/ no está al lado; nada que comprobar.');
    process.exit(0);
}

const php = "echo json_encode(['es' => require 'lang/es/calendar.php', 'en' => require 'lang/en/calendar.php'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);";
const textos = JSON.parse(execFileSync('php', ['-r', php], { cwd: original, encoding: 'utf8' }));
const propios = JSON.parse(readFileSync(ruta('../src/locale/propios.json'), 'utf8'));
// Los de leer un .ics son del servidor, y `hook_missing` habla de clases de PHP.
const sobra = (clave) => clave.startsWith('ical_') || clave === 'hook_missing';

let desfasado = false;
for (const [idioma, todos] of Object.entries(textos)) {
    const claves = Object.fromEntries(Object.entries(todos).filter(([clave]) => !sobra(clave)));
    const salida = [
        '// Generado por scripts/locale-sync.mjs desde kore-calendar. No editar a mano.',
        ...(idioma === 'es' ? [] : ["import type { KoreCalendarMessages } from './es';", '']),
        `export const ${idioma}${idioma === 'es' ? '' : ': KoreCalendarMessages'} = ${JSON.stringify({ ...claves, ...propios[idioma] }, null, 4)};`,
        ...(idioma === 'es' ? ['', 'export type KoreCalendarMessages = Record<keyof typeof es, string>;'] : []),
        '',
    ].join('\n');
    const destino = ruta(`../src/locale/${idioma}.ts`);
    if (!process.argv.includes('--check')) writeFileSync(destino, salida);
    else if (!existsSync(destino) || readFileSync(destino, 'utf8') !== salida) desfasado = true;
}

if (desfasado) {
    console.error('src/locale/ difiere de kore-calendar. Ejecuta: npm run locale:sync');
    process.exit(1);
}
console.log('locale-sync: al día.');
