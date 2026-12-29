/** Lo que hay escrito en el formulario de un evento: fechas y horas por separado, y el final inclusivo. */
import type { CalendarItem } from '../data/events';
import { addDays, formatMarker, parseMarker, type Marker } from '../time/marker';

export interface FormFields {
    title: string;
    allDay: boolean;
    startDate: string | null;
    startTime: string | null;
    /** El último día que ocupa, si es de día completo: «del 14 al 16» incluye el 16. */
    endDate: string | null;
    endTime: string | null;
    resourceId: string | null;
    color: string | null;
}

/** Con qué se abre. `end` no entra. */
export interface FormStart {
    title?: string;
    start: Marker;
    end: Marker | null;
    allDay: boolean;
    resourceId: string | null;
    color?: string | null;
}

export const startOf = (item: CalendarItem): FormStart => ({
    // Lo que llega de una base de datos puede venir vacío.
    title: String(item.event.title ?? ''),
    start: item.start,
    end: item.hasEnd ? item.end : null,
    allDay: item.allDay,
    resourceId: item.resourceIds[0] ?? null,
    color: item.event.color ?? null,
});

const split = (at: Marker): [string, string] => [formatMarker(at).slice(0, 10), formatMarker(at).slice(11, 16)];

export function fieldsOf({ title = '', start, end, allDay, resourceId, color = null }: FormStart): FormFields {
    const [startDate, startTime] = split(start);
    const [endDate, endTime] = end === null ? [null, null] : split(allDay ? addDays(end, -1) : end);
    return { title, allDay, startDate, startTime: allDay ? null : startTime, endDate, endTime: allDay ? null : endTime, resourceId, color: color || null };
}

/** `null` si falta algo o no se entiende. */
export function readAt(date: string | null, time: string | null, allDay: boolean): Marker | null {
    if (!date || (!allDay && !time)) return null;
    return parseMarker(allDay ? date : `${date} ${time}`);
}

/** El inicio, y el final exclusivo. Lo que no se ha tocado conserva sus segundos. */
export function readSpan(fields: FormFields, opened: FormStart): { start: Marker | null; end: Marker | null } {
    const was = fieldsOf(opened);
    const isSame = (date: 'startDate' | 'endDate', time: 'startTime' | 'endTime'): boolean =>
        fields.allDay === was.allDay && fields[date] === was[date] && (fields.allDay || fields[time] === was[time]);
    const last = readAt(fields.endDate, fields.endTime, fields.allDay);
    return {
        start: isSame('startDate', 'startTime') ? opened.start : readAt(fields.startDate, fields.startTime, fields.allDay),
        end: isSame('endDate', 'endTime') ? opened.end : last !== null && fields.allDay ? addDays(last, 1) : last,
    };
}

/** Al mover el inicio, el final lo sigue: dura lo mismo. */
export function shiftStart(fields: FormFields, to: Pick<FormFields, 'startDate' | 'startTime'>): void {
    const { allDay } = fields;
    const before = readAt(fields.startDate, fields.startTime, allDay);
    const end = readAt(fields.endDate, fields.endTime, allDay);
    Object.assign(fields, to);
    const after = readAt(to.startDate, to.startTime, allDay);
    if (before === null || end === null || after === null) return;
    const [date, time] = split(end + after - before);
    fields.endDate = date;
    if (!allDay) fields.endTime = time;
}

/** Al pasar a día completo, uno que acaba a las 00:00 no ocupa el día que empieza entonces. */
export function dropMidnight(fields: FormFields): void {
    if (fields.endTime !== '00:00' || !fields.startDate || !fields.endDate || fields.endDate <= fields.startDate) return;
    fields.endDate = split(addDays(parseMarker(fields.endDate)!, -1))[0];
}

/** Al dejar de ser de día completo hace falta una hora. */
export function giveTimes(fields: FormFields, time: string, seconds: number): void {
    if (!fields.startDate) return;
    if (fields.startTime) {
        // La que tenía antes: las 00:00 vuelven a ser las del día siguiente.
        if (fields.endTime === '00:00' && fields.endDate) fields.endDate = split(addDays(parseMarker(fields.endDate)!, 1))[0];
        return;
    }
    fields.startTime = time;
    if (!fields.endDate || fields.endTime) return;
    const start = readAt(fields.startDate, time, false);
    if (start === null) return;
    if (fields.endDate > fields.startDate) fields.endTime = time;
    else [fields.endDate, fields.endTime] = split(start + seconds);
}
