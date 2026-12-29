import { placeable, type CalendarItem } from '../data/events';
import type { EventCompare } from '../data/order';
import { byResource, withoutResource, type ResourceNode } from '../data/resources';
import { gapsOf, openIntervals, type HoursBlock } from '../time/hours';
import { DAY, MINUTE, startOfDay, type Marker } from '../time/marker';
import { intersect, intersects, type DateRange } from '../time/range';
import type { ViewRange } from '../time/view';
import { sliceDays, toSources, type DaySegment } from './days';
import { placeDayRow } from './day-row';
import type { DaySlice } from './month';
import { placeTimeColumn } from './time-column';

export interface TimeGridEvent {
    key: string;
    item: CalendarItem;
    /** En tanto por ciento de la columna. */
    top: number;
    height: number;
    left: number;
    right: number;
    /** Cuántos tiene debajo: es su orden de capas. */
    depth: number;
    /** Otro le tapa el borde. */
    isCovered: boolean;
    /** Tan corto que solo cabe una línea. */
    isShort: boolean;
    isStart: boolean;
    isEnd: boolean;
}

export interface TimeGridColumn {
    key: string;
    date: Marker;
    resource: ResourceNode | null;
    isToday: boolean;
    isPast: boolean;
    events: TimeGridEvent[];
    /** Los que no caben uno al lado de otro. */
    more: { key: string; top: number; height: number; items: CalendarItem[] }[];
    /** Las horas cerradas. */
    closed: { top: number; height: number }[];
    /** Por dónde va la hora actual, o `null` si no es hoy. */
    now: number | null;
}

export interface TimeGridLayout {
    kind: 'time-grid';
    columns: TimeGridColumn[];
    allDay: {
        slices: Omit<DaySlice, 'look'>[];
        rowCount: number;
        cells: { hidden: CalendarItem[]; all: CalendarItem[] }[];
    };
    /** Las rayas. `time`: segundos desde las 00:00. */
    slots: { time: number; top: number }[];
}

export interface TimeGridOptions {
    compare: EventCompare;
    /** `null`: una columna por día. Una lista: una por día y recurso. */
    resources?: readonly ResourceNode[] | null;
    datesAboveResources?: boolean;
    hours?: readonly HoursBlock[];
    /** De qué hora a qué hora, en segundos. Puede pasar de las 24:00. */
    slotMin?: number;
    slotMax?: number;
    slotSeconds?: number;
    /** Lo que ocupa como poco un evento. */
    minSeconds?: number;
    /** Hasta cuánto es corto. */
    shortSeconds?: number;
    nextDayThreshold?: number;
    strict?: boolean;
    slicing?: boolean;
    maxStack?: number | null;
    overlap?: boolean;
    allDayMaxRows?: number | null;
    /** Una columna más para los que no son de ningún recurso, si los hay. */
    unassigned?: boolean;
}

export function layoutTimeGrid(range: ViewRange, items: readonly CalendarItem[], now: Marker, options: TimeGridOptions): TimeGridLayout {
    const { slotMin = 0, slotMax = DAY, slotSeconds = 1800 } = options;
    const axis = Math.max(1, slotMax - slotMin);
    const percent = (seconds: number) => (seconds / axis) * 100;
    const shown = placeable(items);
    const resources = options.resources ?? [];
    const loose = resources.length && options.unassigned ? withoutResource(shown, resources).filter((item) => range.days.some((day) => intersects(item, { start: day + slotMin, end: day + slotMax }))) : [];
    const columns = columnsOf(range.days, loose.length ? [...resources, null] : resources, options.datesAboveResources ?? false);

    const slots: TimeGridLayout['slots'] = [];
    for (let time = slotMin; time < slotMax; time += slotSeconds >= MINUTE ? slotSeconds : 1800) slots.push({ time, top: percent(time - slotMin) });

    const timed = shown.filter(({ allDay }) => !allDay);
    const own = byResource(timed);
    const free = resources.length ? loose.filter(({ allDay }) => !allDay) : timed;
    const today = startOfDay(now);
    // Pasadas las 24:00, la madrugada de hoy sale todavía en la columna de ayer.
    const nowDate = columns.find(({ date }) => now >= date + slotMin && now < date + slotMax)?.date;
    return {
        kind: 'time-grid',
        slots,
        allDay: layoutAllDay(columns, shown.filter(({ allDay }) => allDay), resources.length ? loose.filter(({ allDay }) => allDay) : null, range.active, options),
        columns: columns.map(({ date, resource }): TimeGridColumn => {
            const span = { start: date + slotMin, end: date + slotMax };
            const hours = resource?.hours ?? options.hours ?? [];
            return {
                key: resource ? `${resource.id}:${date}` : String(date),
                date,
                resource,
                isToday: date === today,
                isPast: date < today,
                now: date === nowDate ? percent(now - span.start) : null,
                closed: gapsOf(span, openIntervals(hours, span)).map(({ start, end }) => ({ top: percent(start - span.start), height: percent(end - start) })),
                ...layoutColumn(resource ? own.get(resource.id) ?? [] : free, span, percent, options),
            };
        }),
    };
}

interface Column {
    date: Marker;
    resource: ResourceNode | null;
}

/** `null` entre los recursos: la de los que no tienen ninguno. */
function columnsOf(days: readonly Marker[], resources: readonly (ResourceNode | null)[], datesAbove: boolean): Column[] {
    if (!resources.length) return days.map((date) => ({ date, resource: null }));
    return datesAbove
        ? days.flatMap((date) => resources.map((resource) => ({ date, resource })))
        : resources.flatMap((resource) => days.map((date) => ({ date, resource })));
}

function layoutColumn(items: readonly CalendarItem[], span: DateRange, percent: (seconds: number) => number, options: TimeGridOptions) {
    const { minSeconds = 900, shortSeconds = 1800 } = options;
    const parts = items
        .map((item) => ({ item, part: intersect(item, span) }))
        .filter((entry): entry is { item: CalendarItem; part: DateRange } => entry.part !== null)
        .sort((a, b) => options.compare(a.item, b.item));
    const { placed, hidden } = placeTimeColumn(parts.map(({ item, part }, order) => ({
        key: item.key,
        order,
        start: part.start,
        end: Math.max(part.end, Math.min(span.end, part.start + minSeconds)),
        isStart: part.start === item.start,
        isEnd: part.end === item.end,
        payload: item,
    })), options);
    return {
        events: placed.map(({ source, left, right, depth, above }): TimeGridEvent => ({
            key: source.key,
            item: source.payload,
            top: percent(source.start - span.start),
            height: percent(source.end - source.start),
            left: left * 100,
            right: right * 100,
            depth,
            isCovered: (options.overlap ?? true) && above > 0,
            isShort: source.end - source.start <= shortSeconds,
            isStart: source.isStart,
            isEnd: source.isEnd,
        })),
        more: hidden.map(({ key, start, end, sources }) => ({
            key,
            top: percent(start - span.start),
            height: percent(end - start),
            items: sources.map(({ payload }) => payload),
        })),
    };
}

function layoutAllDay(columns: readonly Column[], items: readonly CalendarItem[], loose: readonly CalendarItem[] | null, active: DateRange, options: TimeGridOptions): TimeGridLayout['allDay'] {
    const groups = new Map<string | null, number[]>();
    columns.forEach(({ resource }, index) => {
        const id = resource?.id ?? null;
        groups.set(id, [...groups.get(id) ?? [], index]);
    });
    const own = byResource(items);
    const segments: DaySegment[] = [];
    for (const [id, indexes] of groups) {
        const days = indexes.map((index) => columns[index]!.date);
        for (const item of id === null ? loose ?? items : own.get(id) ?? []) {
            const segment = sliceDays(item, days, active, options.nextDayThreshold);
            if (!segment) continue;
            const covered = indexes.slice(segment.start, segment.end);
            if (covered.at(-1)! - covered[0]! === covered.length - 1) {
                segments.push({ ...segment, start: covered[0]!, end: covered.at(-1)! + 1 });
                continue;
            }
            // Con las fechas encima de los recursos, los días de uno no van seguidos.
            covered.forEach((column, k) => segments.push({
                item,
                start: column,
                end: column + 1,
                isStart: segment.isStart && k === 0,
                isEnd: segment.isEnd && k === covered.length - 1,
            }));
        }
    }
    const { slices, rowCount, cells } = placeDayRow(toSources(segments, options.compare), columns.length, {
        maxRows: options.allDayMaxRows === undefined ? 5 : options.allDayMaxRows,
        strict: options.strict,
        slicing: options.slicing,
    });
    return {
        rowCount,
        slices: slices.map(({ payload, ...slice }) => ({ ...slice, item: payload.item })),
        cells: cells.map(({ hidden, all }) => ({ hidden: hidden.map(({ item }) => item), all: all.map(({ item }) => item) })),
    };
}
