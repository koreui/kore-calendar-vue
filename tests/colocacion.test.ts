import { describe, expect, it } from 'vitest';
import { readEvents } from '../src/data/events';
import { eventOrder } from '../src/data/order';
import { readResources } from '../src/data/resources';
import { placeDayRow } from '../src/layout/day-row';
import { layoutMonth } from '../src/layout/month';
import { layoutTimeGrid } from '../src/layout/time-grid';
import { placeTimeColumn } from '../src/layout/time-column';
import { layoutTimeline } from '../src/layout/timeline';
import { parseMarker } from '../src/time/marker';
import { viewRange } from '../src/time/view';

/** mulberry32: los mismos casos en cada ejecución. */
function random(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const at = (text: string) => parseMarker(text)!;
const compare = eventOrder(undefined, 'es');
const sourcesOf = (next: () => number, columns: number, count: number) => Array.from({ length: count }, (_, order) => {
    const start = Math.floor(next() * columns);
    return { key: `e${order}`, order, start, end: Math.min(columns, start + 1 + Math.floor(next() * 4)), isStart: true, isEnd: true, payload: order };
});

describe('una fila de días', () => {
    it('ningún evento desaparece, se repite ni pisa a otro', () => {
        for (let seed = 1; seed <= 400; seed++) {
            const next = random(seed);
            const sources = sourcesOf(next, 7, Math.floor(next() * 14));
            const options = { strict: seed % 2 === 0, slicing: seed % 5 !== 0, maxEvents: seed % 3 === 1 ? seed % 4 : null, maxRows: seed % 3 === 2 ? 1 + (seed % 4) : null };
            const { slices, cells } = placeDayRow(sources, 7, options);
            const label = JSON.stringify({ seed, ...options });

            expect(new Set(slices.map(({ key }) => key)).size, label).toBe(slices.length);
            for (let column = 0; column < 7; column++) {
                const visible = slices.filter(({ start, end }) => start <= column && column < end);
                expect(new Set(visible.map(({ row }) => row)).size, label).toBe(visible.length);
                const expected = sources.filter(({ start, end }) => start <= column && column < end).map(({ payload }) => payload);
                expect(cells[column]!.all, label).toEqual(expected);
                expect([...visible.map(({ payload }) => payload), ...cells[column]!.hidden].sort((a, b) => a - b), label).toEqual(expected);
                // Con un tope de filas, el aviso cabe debajo.
                if (options.maxRows !== null && cells[column]!.hidden.length) {
                    expect(Math.max(-1, ...visible.map(({ row }) => row)), label).toBeLessThan(Math.max(0, options.maxRows - 1));
                }
            }
        }
    });

    it('parte el largo para enseñar al menos un trozo', () => {
        const source = (key: string, order: number, start: number, end: number) => ({ key, order, start, end, isStart: true, isEnd: true, payload: key });
        const { slices, cells } = placeDayRow([source('a', 0, 0, 2), source('largo', 1, 0, 5)], 5, { maxEvents: 1 });
        expect(slices.map(({ payload, start, end, isSlice, isStart }) => [payload, start, end, isSlice, isStart])).toEqual([['a', 0, 2, false, true], ['largo', 2, 5, true, false]]);
        expect(cells.map(({ hidden }) => hidden.length)).toEqual([1, 1, 0, 0, 0]);
    });
});

describe('una columna de horas', () => {
    it('sin pisarse, dos que chocan nunca comparten sitio', () => {
        for (let seed = 1; seed <= 300; seed++) {
            const next = random(seed);
            const sources = sourcesOf(next, 48, 25);
            const { placed, hidden } = placeTimeColumn(sources, { overlap: false, maxStack: seed % 3 ? null : 2 });
            expect(placed.length + hidden.flatMap((group) => group.sources).length).toBe(sources.length);
            for (const a of placed) {
                expect(a.left + a.right).toBeLessThan(1);
                for (const b of placed) {
                    if (a === b || a.source.start >= b.source.end || b.source.start >= a.source.end) continue;
                    expect(a.left >= 1 - b.right - 1e-9 || b.left >= 1 - a.right - 1e-9, `semilla ${seed}`).toBe(true);
                }
            }
        }
    });
});

describe('rapidez', () => {
    const next = random(7);
    const resources = Array.from({ length: 2000 }, (_, i) => ({ id: i, title: `Sala ${i}` }));
    const events = readEvents(Array.from({ length: 10_000 }, (_, id) => {
        const day = 1 + Math.floor(next() * 28);
        const hour = Math.floor(next() * 23);
        const text = (h: number) => `2026-10-${String(day).padStart(2, '0')} ${String(h).padStart(2, '0')}:00`;
        return { id, title: `Evento ${id}`, start: text(hour), end: text(hour + 1), resourceIds: [Math.floor(next() * 2000)] };
    }));
    const took = (run: () => unknown) => {
        const from = performance.now();
        run();
        return performance.now() - from;
    };

    it('diez mil eventos se colocan sin que se note', () => {
        const [month, week] = [viewRange('month', at('2026-10-12')), viewRange('week', at('2026-10-12'))];
        expect(took(() => layoutMonth(month, events, at('2026-10-12'), { compare, maxEvents: 3 }))).toBeLessThan(1500);
        expect(took(() => layoutTimeGrid(week, events, at('2026-10-12'), { compare }))).toBeLessThan(1500);
    });

    it('el cronograma solo coloca las filas que se piden', () => {
        const nodes = readResources(resources);
        const range = viewRange('timeline-month', at('2026-10-12'));
        let layout!: ReturnType<typeof layoutTimeline>;
        expect(took(() => {
            layout = layoutTimeline(range, events, at('2026-10-12'), { compare, resources: nodes, slotSeconds: 86_400 });
        })).toBeLessThan(600);
        const row = layout.rows[5]!;
        if (row.type !== 'resource') throw new Error('se esperaba un recurso');
        expect(layout.track(row)).toBe(layout.track(row));
        expect(layout.rows).toHaveLength(2000);
    });
});
