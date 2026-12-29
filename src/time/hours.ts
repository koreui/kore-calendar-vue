/** El horario laboral: qué horas están abiertas. */
import { addDays, DAY, HOUR, MINUTE, startOfDay, weekdayOf, type Marker } from './marker';
import { daysFrom, type DateRange } from './range';

export interface KoreBusinessHoursBlock {
    /** 0 es domingo. De lunes a viernes si no se dice. */
    daysOfWeek?: readonly number[];
    /** `09:00` si no se dice. */
    startTime?: string;
    /** `17:00` si no se dice. Un turno de noche acaba pasadas las 24:00: `26:00`. */
    endTime?: string;
}

/** `true`: de lunes a viernes, de 9 a 17. `false` o una lista vacía: siempre abierto. */
export type KoreBusinessHours = boolean | KoreBusinessHoursBlock | readonly KoreBusinessHoursBlock[];

export interface HoursBlock {
    days: ReadonlySet<number>;
    start: number;
    end: number;
}

/** `08:00`, `26:00` o `-02:00`, en segundos. */
export function parseTime(value: string): number {
    const match = /^(-)?(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(value.trim());
    if (!match) throw new Error(`[kore-calendar] Hora no válida: «${value}». Se espera HH:MM, por ejemplo 08:00 o 26:00.`);
    const seconds = Number(match[2]) * HOUR + Number(match[3]) * MINUTE + Number(match[4] ?? 0);
    return match[1] ? -seconds : seconds;
}

function parseBlock({ daysOfWeek = [1, 2, 3, 4, 5], startTime = '09:00', endTime = '17:00' }: KoreBusinessHoursBlock): HoursBlock {
    const [start, end] = [parseTime(startTime), parseTime(endTime)];
    if (start < 0 || start >= DAY || end <= start || end > 2 * DAY) {
        throw new Error(`[kore-calendar] Horario no válido: de ${startTime} a ${endTime}. Un turno que cruza la medianoche acaba pasadas las 24:00, por ejemplo 26:00.`);
    }
    return { days: new Set(daysOfWeek), start, end };
}

/** Una lista vacía es «siempre abierto». */
export function parseHours(hours: KoreBusinessHours | null | undefined): HoursBlock[] {
    if (!hours) return [];
    if (hours === true) return [parseBlock({})];
    return (Array.isArray(hours) ? hours as readonly KoreBusinessHoursBlock[] : [hours as KoreBusinessHoursBlock]).map(parseBlock);
}

/** Lo abierto dentro de `range`, en orden y sin solapes. */
export function openIntervals(hours: readonly HoursBlock[], range: DateRange): DateRange[] {
    if (range.end <= range.start) return [];
    if (!hours.length) return [range];
    const spans: DateRange[] = [];
    // Desde la víspera: un turno de noche entra en el día siguiente.
    for (let day = addDays(startOfDay(range.start), -1); day < range.end; day += DAY) {
        for (const block of hours) {
            if (!block.days.has(weekdayOf(day))) continue;
            const start = Math.max(range.start, day + block.start);
            const end = Math.min(range.end, day + block.end);
            if (start < end) spans.push({ start, end });
        }
    }
    spans.sort((a, b) => a.start - b.start);
    const merged: DateRange[] = [];
    for (const span of spans) {
        const last = merged.at(-1);
        if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
        else merged.push(span);
    }
    return merged;
}

/** Lo que queda de `range` al quitarle `intervals`. */
export function gapsOf(range: DateRange, intervals: readonly DateRange[]): DateRange[] {
    const gaps: DateRange[] = [];
    let cursor = range.start;
    for (const { start, end } of intervals) {
        if (start > cursor) gaps.push({ start: cursor, end: start });
        cursor = Math.max(cursor, end);
    }
    if (cursor < range.end) gaps.push({ start: cursor, end: range.end });
    return gaps;
}

export const opensOn = (hours: readonly HoursBlock[], day: Marker): boolean => openIntervals(hours, daysFrom(startOfDay(day), 1)).length > 0;
