/** De lo que manda el servidor, o de lo que escribes a mano, a algo que se puede colocar. */
import { addDays, DAY, parseMarker, startOfDay, type Marker } from '../time/marker';
import { intersect, type DateRange } from '../time/range';

export type KoreEventDisplay = 'auto' | 'block' | 'list-item' | 'background' | 'none';

export interface KoreCalendarEvent<Meta = unknown> {
    id: string | number;
    title: string;
    /** Hora de pared, sin zona: `2026-10-12` o `2026-10-12 09:00`. */
    start: string;
    /** Exclusivo. Sin él dura una hora, o un día si es de día completo. */
    end?: string | null;
    /** `false`: `end` es el que se le supone. Lo dice el servidor. */
    hasEnd?: boolean;
    /** Sin decirlo, lo es si empieza y acaba en días sin hora. */
    allDay?: boolean;
    /** Única por ocurrencia. La pone el servidor en las series. */
    key?: string;
    resourceIds?: readonly (string | number)[];
    /** Los de un grupo se pueden solapar entre sí. */
    groupId?: string | number | null;
    /** Un token de kore-ui (`primary`, `chart-3`) o un color CSS. */
    color?: string | null;
    url?: string | null;
    display?: KoreEventDisplay;
    /** Mandan sobre `rules.editable`. */
    canMove?: boolean;
    canResize?: boolean;
    canEdit?: boolean;
    /** `false`: no admite nada encima. */
    overlap?: boolean;
    /** Es una fecha de una serie. */
    recurring?: boolean;
    /** La serie de la que salió, si es una fecha modificada: no choca con sus hermanas. */
    seriesId?: string | number | null;
    /** Las claves de los eventos con los que choca, o de los primeros. */
    conflictsWith?: readonly string[];
    /** Con cuántos choca, si en `conflictsWith` no van todos. */
    conflictCount?: number;
    meta?: Meta;
}

/** Un evento con sus fechas ya leídas. */
export interface CalendarItem<Meta = unknown> extends DateRange {
    key: string;
    event: KoreCalendarEvent<Meta>;
    allDay: boolean;
    hasEnd: boolean;
    resourceIds: string[];
    display: KoreEventDisplay;
}

export interface EventDefaults {
    timedSeconds: number;
    allDayDays: number;
}

export const EVENT_DEFAULTS: EventDefaults = { timedSeconds: 3600, allDayDays: 1 };

const isDay = (text: string) => /^\s*\d{4}-\d{2}-\d{2}\s*$/.test(text);

function readEvent<Meta>(event: KoreCalendarEvent<Meta>, defaults: EventDefaults): CalendarItem<Meta> | string {
    const from = parseMarker(event.start);
    if (from === null) return `no entiendo su inicio, «${event.start}»`;
    const to = event.end ? parseMarker(event.end) : null;
    if (event.end && to === null) return `no entiendo su final, «${event.end}»`;

    const allDay = event.allDay ?? (isDay(event.start) && (!event.end || isDay(event.end)));
    let [start, end]: [Marker, Marker] = [from, to ?? from];
    const hasEnd = event.hasEnd !== false && (allDay ? startOfDay(end) > startOfDay(start) : end > start);
    if (allDay) {
        [start, end] = [startOfDay(start), startOfDay(end)];
        if (end <= start) end = addDays(start, Math.max(1, defaults.allDayDays));
    } else if (end <= start) {
        end = start + Math.max(1, defaults.timedSeconds);
    }
    return {
        key: event.key ?? `${event.id}:${start}`,
        event,
        start,
        end,
        allDay,
        hasEnd,
        resourceIds: [...new Set((event.resourceIds ?? []).map(String))],
        display: event.display ?? 'auto',
    };
}

/**
 * Un evento que no se entiende se salta: uno malo no puede dejar la página en blanco.
 * `onSkip` dice cuál y por qué.
 */
export function readEvents<Meta>(
    events: readonly KoreCalendarEvent<Meta>[],
    defaults: EventDefaults = EVENT_DEFAULTS,
    onSkip?: (event: KoreCalendarEvent<Meta>, reason: string) => void,
): CalendarItem<Meta>[] {
    const items: CalendarItem<Meta>[] = [];
    const seen = new Set<string>();
    for (const event of events) {
        const item = readEvent(event, defaults);
        if (typeof item === 'string') onSkip?.(event, item);
        else if (seen.has(item.key)) onSkip?.(event, `la clave «${item.key}» está repetida`);
        else {
            seen.add(item.key);
            items.push(item);
        }
    }
    return items;
}

/** Los que ocupan sitio. */
export const placeable = <T extends CalendarItem>(items: readonly T[]): T[] =>
    items.filter(({ display }) => display !== 'background' && display !== 'none');

/** Los días que toca. Uno que acaba de madrugada, antes de `threshold`, no ocupa el día siguiente. */
export function coveredDays(item: Pick<CalendarItem, 'start' | 'end' | 'allDay'>, threshold = 0): DateRange {
    if (item.allDay) return { start: item.start, end: item.end };
    const start = startOfDay(item.start);
    let end = startOfDay(item.end);
    const into = item.end - end;
    if (into > 0 && into >= threshold) end += DAY;
    return { start, end: Math.max(end, start + DAY) };
}

/**
 * Los días que ocupa en un cronograma por días, donde una hora sería una raya sin sitio para su nombre.
 * Uno que no llega a un día, como un turno de noche, solo el de su inicio, si se ve.
 */
export function wholeDays(item: Pick<CalendarItem, 'start' | 'end' | 'allDay'>, axis: DateRange, threshold?: number): DateRange {
    const first = startOfDay(item.start);
    const isShort = !item.allDay && item.end - item.start < DAY;
    const own = isShort ? { start: first, end: first + DAY } : coveredDays(item, threshold);
    return intersect(own, axis) ? own : { start: first, end: startOfDay(Math.max(item.start, item.end - 1)) + DAY };
}
