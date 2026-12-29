/** `docs/calendar.md` contra el código: que las tablas digan las props que hay, con sus valores. El formato está en `../kore-ui-vue/CLAUDE.md`. */
import { createKoreUi } from '@kore-ui/vue';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from 'vue';
import { KoreCalendar } from '../src';
import { useCalendarSettings } from '../src/config';

const markdown = readFileSync(join(import.meta.dirname, '../docs/calendar.md'), 'utf8');
const props = markdown.split(/^## /m).find((parte) => parte.startsWith('Props\n'))!;
const [propias, ajustes] = props.split('### Ajustes\n') as [string, string];

const celdas = (linea: string): string[] => linea.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

function tabla(texto: string): Map<string, string> {
    const [cabecera, , ...filas] = texto.split('\n').filter((l) => l.startsWith('|')).map(celdas);
    expect(cabecera).toEqual(['Prop', 'Tipo', 'De fábrica', 'Descripción']);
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

describe('docs/calendar.md', () => {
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

    it('se dirige a quien solo usa Vue, y cada bloque de código dice su lenguaje', () => {
        expect(markdown.match(/Livewire|Blade|Alpine|wire:|x-kore|PHP/g)).toBeNull();
        const vallas = markdown.split('\n').filter((l) => l.trim().startsWith('```'));
        expect(vallas.filter((v, i) => i % 2 === 0 && v.trim() === '```')).toEqual([]);
    });

    it('los enlaces internos llevan a un título', () => {
        const anclas = [...markdown.matchAll(/^#+ (.+)$/gm)].map(([, t]) => t!.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-'));
        for (const [, ancla] of markdown.matchAll(/\]\(#([^)]+)\)/g)) expect(anclas).toContain(ancla);
    });
});
