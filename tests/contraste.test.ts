/** Los mismos calendarios al azar que resolvió el motor PHP del original (`scripts/casos.php`). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { eventOrder } from '../src/data/order';
import { readEvents, type CalendarItem } from '../src/data/events';
import { readResources } from '../src/data/resources';
import { layoutList } from '../src/layout/list';
import { layoutMonth } from '../src/layout/month';
import { layoutTimeGrid } from '../src/layout/time-grid';
import { layoutTimeline } from '../src/layout/timeline';
import { parseHours } from '../src/time/hours';
import { formatDate, formatMarker, parseMarker } from '../src/time/marker';
import { viewRange, weekNumber, type ViewOptions } from '../src/time/view';

const load = (name: string) => JSON.parse(readFileSync(process.env[`CASOS_${name.toUpperCase()}`] ?? `${import.meta.dirname}/fixtures/${name}.json`, 'utf8')) as any[];
const at = (text: string) => parseMarker(text)!;
const optionsOf = ({ firstDay, numbering, ...rest }: any): ViewOptions => ({ week: { firstDay, numbering }, ...rest });
const ids = (items: readonly CalendarItem[]) => items.map(({ event }) => event.id);

/** PHP redondea a cuatro decimales. */
const round = (value: unknown): unknown => {
    if (typeof value === 'number') return Math.round(value * 1000) / 1000 || 0;
    if (Array.isArray(value)) return value.map(round);
    return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, round(inner)])) : value ?? null;
};

function solve({ view, date, viewOptions, now: nowText, options: o, resources: rawResources, events }: any) {
    const range = viewRange(view, at(date), optionsOf(viewOptions));
    const items = readEvents(events);
    const resources = readResources(rawResources, 'es');
    const now = at(nowText);
    const shared = { ...o, compare: eventOrder(o.order, 'es'), hours: parseHours(o.hours) };
    const slice = (s: any) => [s.item.event.id, s.start, s.end, s.row, s.isStart, s.isEnd];

    if (view === 'month') {
        return layoutMonth(range, items, now, {
            ...shared,
            // Con otro primer día el original numera mal: eso se mira en los rangos.
            weekNumbers: viewOptions.firstDay === 1 || viewOptions.numbering === 'january' ? optionsOf(viewOptions).week : null,
        }).weeks.map((week) => ({
            rowCount: week.rowCount,
            week: week.weekNumber,
            slices: week.slices.map((s) => [...slice(s), s.isSlice, s.look]),
            cells: week.cells.map((c) => [formatDate(c.date), c.isToday, c.isPast, c.isOther, c.isDisabled, c.isClosed, c.hidden.length, ids(c.all)]),
        }));
    }
    if (view === 'list') {
        return layoutList(range, items, now, shared).days.map((day) => [formatDate(day.date), day.isToday, day.entries.map(({ item, part }) => [item.event.id, part])]);
    }
    if (view.startsWith('timeline')) {
        const layout = layoutTimeline(range, items, now, { ...shared, resources, slotSeconds: o.timelineSlot });
        return {
            slots: layout.slots.length,
            now: layout.now,
            rows: layout.rows.map((row) => {
                if (row.type === 'group') return [row.key, row.count];
                const { events: placed, levels, closed } = layout.track(row);
                return [row.key, row.resource!.depth, levels, placed.map((e) => [e.item.event.id, e.left, e.width, e.level, e.isStart, e.isEnd]), closed.map((c) => [c.left, c.width])];
            }),
        };
    }
    const layout = layoutTimeGrid(range, items, now, { ...shared, resources: view.startsWith('resource') ? resources : null });
    const nowColumn = layout.columns.findIndex((column) => column.now !== null);
    return {
        now: [layout.columns[nowColumn]?.now, nowColumn < 0 ? null : nowColumn],
        slots: layout.slots.length,
        allDay: [layout.allDay.rowCount, layout.allDay.slices.map(slice), layout.allDay.cells.map((c) => [c.hidden.length, ids(c.all)])],
        columns: layout.columns.map((c) => [
            formatDate(c.date), c.resource?.id, c.isToday,
            c.events.map((e) => [e.item.event.id, e.top, e.height, e.left, e.right, e.depth, e.isCovered, e.isShort]),
            c.more.map((m) => [m.top, m.height, ids(m.items)]),
            c.closed.map((x) => [x.top, x.height]),
        ]),
    };
}

/** Con cuatro decimales a un lado y todos al otro, el redondeo puede caer a distinto lado. */
function close(a: unknown, b: unknown): boolean {
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.0011;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, i) => close(value, b[i]));
    if (a && b && typeof a === 'object' && typeof b === 'object') return Object.keys(a).every((key) => close((a as any)[key], (b as any)[key]));
    return a === b;
}

describe('contraste con el original', () => {
    it('da los mismos rangos', () => {
        for (const { view, date, options, ...expected } of load('views')) {
            const range = viewRange(view, at(date), optionsOf(options));
            const text = ({ start, end }: { start: number; end: number }) => [formatMarker(start), formatMarker(end)];
            expect({
                current: text(range.current),
                render: text(range.render),
                active: text(range.active),
                previous: formatMarker(range.previous),
                next: formatMarker(range.next),
                days: range.days.map(formatDate),
                week: weekNumber(at(date), optionsOf(options).week),
            }, `${view} ${date} ${JSON.stringify(options)}`).toEqual(expected);
        }
    });

    it('coloca igual', () => {
        load('layout').forEach((entry, index) => {
            const mine = round(solve(entry));
            const theirs = round(entry.expected);
            if (!close(theirs, mine) || !close(mine, theirs)) expect(mine, `caso ${index}, ${entry.view} ${entry.date}`).toEqual(theirs);
        });
    });
});
