/** `docs/*.md` contra el código: que las tablas digan las props que hay, con sus valores. El formato está en `../kore-ui-vue/CLAUDE.md`. */
import { createKoreUi } from '@kore-ui/vue';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from 'vue';
import { KoreCalendar } from '../src';
import { useCalendarSettings } from '../src/config';
import { FORMATS } from '../src/format';
import { es } from '../src/locale/es';

const carpeta = join(import.meta.dirname, '../docs');
const DOCS = Object.fromEntries(readdirSync(carpeta).map((archivo) => [archivo, readFileSync(join(carpeta, archivo), 'utf8')]));
const seccion = (doc: string, titulo: string): string => DOCS[doc]!.split(/^## /m).find((parte) => parte.startsWith(`${titulo}\n`))!;
const propias = seccion('kore-calendar.md', 'Props');
const ajustes = seccion('configuration.md', 'Ajustes');

const celdas = (linea: string): string[] => linea.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

function tabla(texto: string, primera = 'Prop'): Map<string, string> {
    const [cabecera, , ...filas] = texto.split('\n').filter((l) => l.startsWith('|')).map(celdas);
    expect(cabecera).toEqual([primera, 'Tipo', 'De fábrica', 'Descripción']);
    for (const fila of filas) {
        expect(fila, fila[0]).toHaveLength(4);
        expect(fila[0]).toMatch(/^`[\w:-]+`$/);
    }
    return new Map(filas.map(([nombre, , valor]) => [nombre!.slice(1, -1).replace('v-model:', ''), valor!.replaceAll('`', '')]));
}

function escrito(valor: unknown): string | undefined {
    if (Array.isArray(valor)) return valor.length ? undefined : '[]';
    if (valor && typeof valor === 'object') return Object.keys(valor).length ? undefined : '{}';
    return valor === undefined ? undefined : String(valor);
}

describe('docs', () => {
    const declaradas = (KoreCalendar as unknown as { props: Record<string, { type?: unknown; default?: unknown }> }).props;
    const app = createApp({}).use(createKoreUi());
    const { settings } = app.runWithContext(() => useCalendarSettings())({});

    it('lleva todas las props, y los ajustes en su tabla', () => {
        const reales = Object.keys(declaradas).filter((prop) => !prop.endsWith('Modifiers'));
        expect([...tabla(ajustes).keys()].sort()).toEqual(Object.keys(settings).sort());
        expect([...tabla(propias).keys(), ...tabla(ajustes).keys()].sort()).toEqual(reales.sort());
    });

    it('con sus valores de fábrica', () => {
        for (const [prop, valor] of tabla(propias)) {
            const { type, default: dado } = declaradas[prop]!;
            const real = escrito(typeof dado === 'function' ? dado() : dado) ?? ([type].flat().includes(Boolean) ? 'false' : undefined);
            if (real !== undefined) expect(valor, prop).toBe(real);
        }
        for (const [prop, valor] of tabla(ajustes)) {
            // Salen de `createKoreUi()`, y se dice con palabras.
            if (prop === 'locale' || prop === 'firstDay') continue;
            const real = escrito(settings[prop as keyof typeof settings]);
            if (real !== undefined) expect(valor, prop).toBe(real);
        }
    });

    it('con los formatos y las claves de los textos que hay', () => {
        const formatos = tabla(seccion('configuration.md', 'Formatos'), 'Clave');
        expect([...formatos.keys()].sort()).toEqual(Object.keys(FORMATS).sort());
        for (const [clave, valor] of formatos) {
            const real = JSON.stringify(FORMATS[clave as keyof typeof FORMATS]).replace(/"(\w+)":/g, ' $1: ').replaceAll('"', "'").replace('}', ' }');
            expect(valor, clave).toBe(real);
        }
        for (const fila of seccion('configuration.md', 'Idioma y textos').split('\n').filter((l) => l.startsWith('| `'))) {
            const [claves, textos] = celdas(fila) as [string, string];
            expect(textos).toBe([...claves.matchAll(/`([\w-]+)`/g)].map(([, clave]) => es[clave as keyof typeof es]).join(', '));
        }
    });

    it('con los tokens que hay y lo que valen', () => {
        const css = readFileSync(join(import.meta.dirname, '../theme/index.css'), 'utf8');
        const reales = new Map([.../:root \{([^}]+)\}/.exec(css)![1]!.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, token, valor]) => [token, valor]));
        const escritos = tabla(seccion('theming.md', 'Tokens del calendario'), 'Token');
        expect([...escritos.keys()].sort()).toEqual([...reales.keys()].sort());
        for (const [token, valor] of escritos) expect(valor, token).toBe(reales.get(token));
    });

    it.each(Object.keys(DOCS))('%s se dirige a quien solo usa Vue, y cada bloque de código dice su lenguaje', (doc) => {
        expect(DOCS[doc]!.match(/Livewire|Blade|Alpine|wire:|x-kore|PHP/g)).toBeNull();
        const vallas = DOCS[doc]!.split('\n').filter((l) => l.trim().startsWith('```'));
        expect(vallas.filter((v, i) => i % 2 === 0 && v.trim() === '```')).toEqual([]);
    });

    it.each(Object.keys(DOCS))('los enlaces de %s llevan a un título', (doc) => {
        const anclas = (texto: string) => [...texto.matchAll(/^#+ (.+)$/gm)].map(([, t]) => t!.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-'));
        for (const [, otro, ancla] of DOCS[doc]!.matchAll(/\]\(([\w-]+\.md)?(?:#([^)]+))?\)/g)) {
            const destino = DOCS[otro ?? doc];
            expect(destino, otro).toBeDefined();
            if (ancla) expect(anclas(destino!)).toContain(ancla);
        }
    });
});
