import { coveredDays, placeable, type CalendarItem } from '../data/events';
import type { EventCompare } from '../data/order';
import { DAY, startOfDay, type Marker } from '../time/marker';
import { contains, intersects } from '../time/range';
import type { ViewRange } from '../time/view';

export interface ListEntry {
    item: CalendarItem;
    /** Qué parte del evento cae en este día. */
    part: 'all-day' | 'single' | 'start' | 'middle' | 'end';
}

export interface ListLayout {
    kind: 'list';
    /** Solo los días con algo. */
    days: { date: Marker; isToday: boolean; entries: ListEntry[] }[];
}

function partOf(item: CalendarItem, day: Marker): ListEntry['part'] {
    if (item.allDay) return 'all-day';
    const starts = item.start >= day;
    const ends = item.end <= day + DAY;
    if (starts) return ends ? 'single' : 'start';
    return ends ? 'end' : 'middle';
}

export function layoutList(range: ViewRange, items: readonly CalendarItem[], now: Marker, options: { compare: EventCompare; nextDayThreshold?: number }): ListLayout {
    const sorted = placeable(items).sort(options.compare).map((item) => ({ item, covered: coveredDays(item, options.nextDayThreshold) }));
    const today = startOfDay(now);
    const days = range.days.filter((day) => contains(range.active, day)).map((date) => ({
        date,
        isToday: date === today,
        entries: sorted
            .filter(({ covered }) => intersects(covered, { start: date, end: date + DAY }))
            .map(({ item }) => ({ item, part: partOf(item, date) })),
    }));
    return { kind: 'list', days: days.filter(({ entries }) => entries.length) };
}
