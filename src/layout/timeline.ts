import { placeable, wholeDays, type CalendarItem } from '../data/events';
import type { EventCompare } from '../data/order';
import { byResource, withoutResource, type ResourceNode } from '../data/resources';
import { gapsOf, openIntervals, opensOn, type HoursBlock } from '../time/hours';
import { DAY, MINUTE, secondsOfDay, type Marker } from '../time/marker';
import { eachDay, intersect, intersects, type DateRange } from '../time/range';
import type { ViewRange } from '../time/view';
import { buildLevels } from './placement';

export interface TimelineEvent {
    key: string;
    item: CalendarItem;
    /** En tanto por ciento de la fila. */
    left: number;
    width: number;
    level: number;
    isStart: boolean;
    isEnd: boolean;
    /** Uno tan corto que su nombre va al lado: qué parte de lo que ocupa es él, en tanto por ciento. */
    bar?: { from: number; size: number };
}

export type TimelineRow =
    | { type: 'group'; key: string; label: string; count: number }
    | { type: 'resource'; key: string; resource: ResourceNode | null };

export interface TimelineTrack {
    events: TimelineEvent[];
    /** Cuántas filas de eventos tiene, una como poco. */
    levels: number;
    closed: { left: number; width: number }[];
}

export interface TimelineLayout {
    kind: 'timeline';
    slots: { at: Marker; left: number; isDayStart: boolean }[];
    slotSeconds: number;
    rows: TimelineRow[];
    /** Coloca una fila la primera vez que se pide: con miles, solo las que se ven. */
    track(row: TimelineRow & { type: 'resource' }): TimelineTrack;
    now: number | null;
}

export interface TimelineOptions {
    compare: EventCompare;
    resources?: readonly ResourceNode[] | null;
    slotSeconds?: number;
    strict?: boolean;
    hours?: readonly HoursBlock[];
    /** Que quepa el nombre de todos: por días, cada uno ocupa sus días enteros; por horas, los cortos lo llevan al lado. */
    readable?: boolean;
    nextDayThreshold?: number;
    /** Una fila más para los que no son de ningún recurso, si los hay. */
    unassigned?: boolean;
}

export function layoutTimeline(range: ViewRange, items: readonly CalendarItem[], now: Marker, options: TimelineOptions): TimelineLayout {
    const { resources, hours = [] } = options;
    const slotSeconds = options.slotSeconds! >= MINUTE ? options.slotSeconds! : 3600;
    const axis = range.render;
    const total = axis.end - axis.start;
    const percent = (seconds: number) => (seconds / total) * 100;
    const shown = placeable(items).sort(options.compare);
    const own = byResource(shown);
    const loose = resources?.length && options.unassigned ? withoutResource(shown, resources).filter((item) => intersects(item, axis)) : [];

    const slots: TimelineLayout['slots'] = [];
    for (let at = axis.start; at < axis.end; at += slotSeconds) {
        slots.push({ at, left: percent(at - axis.start), isDayStart: secondsOfDay(at) === 0 });
    }

    const closedOf = (blocks: readonly HoursBlock[]) =>
        closedIn(blocks, axis, slotSeconds).map(({ start, end }) => ({ left: percent(start - axis.start), width: percent(end - start) }));
    const calendarClosed = closedOf(hours);

    const tracks = new Map<string, TimelineTrack>();
    const track: TimelineLayout['track'] = ({ key, resource }) => {
        let placed = tracks.get(key);
        if (!placed) {
            tracks.set(key, placed = {
                ...placeTrack(resource ? own.get(resource.id) ?? [] : resources?.length ? loose : shown, axis, percent, slotSeconds, options),
                closed: resource?.hours ? closedOf(resource.hours) : calendarClosed,
            });
        }
        return placed;
    };
    return {
        kind: 'timeline',
        slots,
        slotSeconds,
        rows: [...rowsOf(resources ?? []), ...(loose.length ? [{ type: 'resource' as const, key: 'none', resource: null }] : [])],
        track,
        now: now >= axis.start && now < axis.end ? percent(now - axis.start) : null,
    };
}

function rowsOf(resources: readonly ResourceNode[]): TimelineRow[] {
    if (!resources.length) return [{ type: 'resource', key: 'all', resource: null }];
    const rowOf = (resource: ResourceNode): TimelineRow => ({ type: 'resource', key: `r:${resource.id}`, resource });
    const groups = new Map<string, ResourceNode[]>();
    for (const node of resources) {
        const label = node.resource.group ?? '';
        groups.set(label, [...groups.get(label) ?? [], node]);
    }
    if (groups.size === 1 && groups.has('')) return resources.map(rowOf);
    return [...groups].flatMap(([label, own]) => [{ type: 'group' as const, key: `g:${label}`, label, count: own.length }, ...own.map(rowOf)]);
}

function placeTrack(items: readonly CalendarItem[], axis: DateRange, percent: (seconds: number) => number, slotSeconds: number, { strict = false, readable: isReadable = false, nextDayThreshold }: TimelineOptions) {
    // Uno de un minuto en una vista de un mes no se vería.
    const minimum = Math.max(1, Math.floor(slotSeconds / 4));
    const isByDay = isReadable && slotSeconds >= DAY;
    const sources = items.flatMap((item, order) => {
        const own = isByDay ? wholeDays(item, axis, nextDayThreshold) : item;
        const part = intersect(own, axis);
        if (!part) return [];
        const bar = { start: part.start, end: Math.min(axis.end, Math.max(part.end, part.start + minimum)) };
        const box = isReadable && !isByDay && bar.end - bar.start <= slotSeconds * 0.75 ? withLabel(bar, axis, slotSeconds) : bar;
        return [{
            key: item.key,
            order,
            ...box,
            isStart: part.start === own.start,
            isEnd: part.end === own.end,
            payload: { item, bar },
        }];
    });
    const { levels } = buildLevels(sources, strict);
    const events = levels.flatMap((entries, level) => entries.map(({ key, payload, start, end, isStart, isEnd }): TimelineEvent => ({
        key,
        item: payload.item,
        left: percent(start - axis.start),
        width: percent(end - start),
        level,
        isStart,
        isEnd,
        ...(payload.bar.end - payload.bar.start < end - start && {
            bar: { from: ((payload.bar.start - start) / (end - start)) * 100, size: ((payload.bar.end - payload.bar.start) / (end - start)) * 100 },
        }),
    })));
    return { events: events.sort((a, b) => a.left - b.left || a.level - b.level), levels: Math.max(1, levels.length) };
}

/** Le reserva una ranura para el nombre: detrás o, si se acaba el día, delante. */
function withLabel({ start, end }: DateRange, axis: DateRange, slotSeconds: number): DateRange {
    const isAfter = axis.end - end >= slotSeconds || start - axis.start < slotSeconds;
    return isAfter ? { start, end: Math.min(axis.end, end + slotSeconds) } : { start: start - slotSeconds, end };
}

/** Con ranuras de un día o más no se pintan horas sueltas: solo los días cerrados enteros. */
function closedIn(hours: readonly HoursBlock[], axis: DateRange, slotSeconds: number): DateRange[] {
    if (!hours.length) return [];
    if (slotSeconds < DAY) return gapsOf(axis, openIntervals(hours, axis));
    const closed: DateRange[] = [];
    for (const day of eachDay(axis)) {
        if (opensOn(hours, day)) continue;
        const last = closed.at(-1);
        if (last?.end === day) last.end = day + DAY;
        else closed.push({ start: day, end: day + DAY });
    }
    return closed;
}
