import { addDays, DAY, startOfDay, type Marker } from './marker';

/** El final no entra. */
export interface DateRange {
    start: Marker;
    end: Marker;
}

export const daysFrom = (start: Marker, days: number): DateRange => ({ start, end: addDays(start, days) });
export const contains = (range: DateRange, at: Marker): boolean => range.start <= at && at < range.end;
export const intersects = (a: DateRange, b: DateRange): boolean => a.start < b.end && b.start < a.end;

export function intersect(a: DateRange, b: DateRange): DateRange | null {
    const start = Math.max(a.start, b.start);
    const end = Math.min(a.end, b.end);
    return start < end ? { start, end } : null;
}

export function eachDay(range: DateRange): Marker[] {
    const days: Marker[] = [];
    for (let day = startOfDay(range.start); day < range.end; day += DAY) days.push(day);
    return days;
}
