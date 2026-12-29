/** Trocear eventos por días. */
import { coveredDays, type CalendarItem } from '../data/events';
import type { EventCompare } from '../data/order';
import { DAY, type Marker } from '../time/marker';
import { intersect, type DateRange } from '../time/range';
import type { Source } from './placement';

export interface DaySegment {
    item: CalendarItem;
    start: number;
    end: number;
    isStart: boolean;
    isEnd: boolean;
}

/** Las columnas de `days` que toca, o `null`. Los días van en orden, aunque falten algunos. */
export function sliceDays(item: CalendarItem, days: readonly Marker[], active: DateRange, threshold = 0): DaySegment | null {
    const covered = coveredDays(item, threshold);
    const shown = intersect(covered, active);
    if (!shown) return null;
    const start = days.findIndex((day) => day >= shown.start && day < shown.end);
    if (start < 0) return null;
    let end = start;
    while (end < days.length && days[end]! < shown.end) end++;
    return {
        item,
        start,
        end,
        isStart: days[start] === covered.start,
        isEnd: days[end - 1]! + DAY === covered.end,
    };
}

export function toSources(segments: DaySegment[], compare: EventCompare): Source<DaySegment>[] {
    return segments.sort((a, b) => compare(a.item, b.item)).map((segment, order) => ({
        key: `${segment.item.key}:${segment.start}`,
        order,
        start: segment.start,
        end: segment.end,
        isStart: segment.isStart,
        isEnd: segment.isEnd,
        payload: segment,
    }));
}
