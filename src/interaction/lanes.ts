/** Dónde se puede soltar algo: un día, una columna de horas o la fila de un recurso. */
import type { CalendarItem } from '../data/events';
import { addDays, DAY, startOfDay, type Marker } from '../time/marker';
import { intersect, type DateRange } from '../time/range';

export interface Lane extends DateRange {
    /** `day`: una celda del mes. `allday`: el carril de todo el día. `time`: una columna de horas. `timeline`: una fila. */
    kind: 'day' | 'allday' | 'time' | 'timeline';
    /** El paso, en segundos. */
    step: number;
    resource: string | null;
}

export interface Hit {
    lane: Lane;
    /** Dónde empieza el paso que hay debajo del puntero. */
    at: Marker;
}

/** Lo que se ve mientras dura el gesto. */
export interface Preview extends DateRange {
    allDay: boolean;
    resource: string | null;
}

/** En la página, para encontrar el carril que hay debajo del puntero. */
export const laneAttrs = ({ kind, start, end, step, resource }: Lane): Record<string, string | undefined> => ({
    'data-kore-lane': [kind, start, end, step].join('|'),
    'data-kore-lane-resource': resource ?? undefined,
});

export function readLane(el: HTMLElement): Lane {
    const [kind, start, end, step] = el.dataset.koreLane!.split('|') as [Lane['kind'], string, string, string];
    return { kind, start: Number(start), end: Number(end), step: Number(step), resource: el.dataset.koreLaneResource ?? null };
}

export const isDayLane = ({ step }: Lane): boolean => step >= DAY;

export function hitIn(lane: Lane, box: DOMRect, x: number, y: number, isRtl: boolean): Hit {
    if (lane.kind === 'day' || lane.kind === 'allday') return { lane, at: lane.start };
    const fraction = lane.kind === 'time'
        ? (y - box.top) / Math.max(box.height, 1)
        : (isRtl ? box.right - x : x - box.left) / Math.max(box.width, 1);
    const steps = Math.floor((Math.min(Math.max(fraction, 0), 1) * (lane.end - lane.start)) / lane.step);
    // Hacia abajo: el paso es el que está debajo del puntero.
    return { lane, at: Math.max(lane.start, Math.min(lane.start + steps * lane.step, lane.end - lane.step)) };
}

const daysApart = (from: Hit, to: Hit): number => startOfDay(to.at) - startOfDay(from.at);

/** A dónde iría su inicio al arrastrarlo de un sitio a otro. */
export function dragTo(item: CalendarItem, from: Hit, to: Hit): { start: Marker; allDay: boolean } {
    const allDay = to.lane.kind === 'allday' || (to.lane.kind !== 'time' && item.allDay);
    // Al cambiar de tipo manda el sitio donde se suelta, no por dónde se cogió.
    if (allDay !== item.allDay) return { start: allDay ? startOfDay(to.at) : to.at, allDay };
    return { start: item.start + (allDay || isDayLane(to.lane) ? daysApart(from, to) : to.at - from.at), allDay };
}

/** El borde nuevo. Nunca lo deja en menos de un paso. */
export function stretchTo(item: CalendarItem, from: Hit, to: Hit, fromStart: boolean): Marker {
    const isByDays = item.allDay || isDayLane(to.lane);
    const least = item.allDay ? DAY : to.lane.step % DAY || 1;
    if (fromStart) {
        return Math.min(isByDays ? item.start + daysApart(from, to) : to.at, item.end - least);
    }
    return Math.max(isByDays ? item.end + daysApart(from, to) : to.at + to.lane.step, item.start + least);
}

/** El tramo entre dos sitios del mismo tipo. */
export function selectBetween(from: Hit, to: Hit): Preview {
    const [first, last] = [Math.min(from.at, to.at), Math.max(from.at, to.at)];
    const { resource, step } = from.lane;
    return isDayLane(from.lane)
        ? { start: startOfDay(first), end: addDays(startOfDay(last), 1), allDay: true, resource }
        : { start: first, end: last + step, allDay: false, resource };
}

/** Qué parte de un carril tapa, en tanto por ciento. */
export function pieceIn(lane: Lane, preview: Preview): { from: number; size: number; isFirst: boolean } | null {
    if (lane.resource !== preview.resource) return null;
    if ((lane.kind === 'allday' && !preview.allDay) || (lane.kind === 'time' && preview.allDay)) return null;
    const part = intersect(lane, preview);
    if (!part) return null;
    const isFirst = part.start === preview.start;
    if (lane.kind === 'day' || lane.kind === 'allday') return { from: 0, size: 100, isFirst };
    const scale = 100 / (lane.end - lane.start);
    return { from: (part.start - lane.start) * scale, size: (part.end - part.start) * scale, isFirst };
}
