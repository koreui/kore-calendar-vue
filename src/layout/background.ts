/** Los eventos `display: 'background'`: tiñen su hueco y no ocupan sitio. */
import type { CalendarItem } from '../data/events';
import { intersect, type DateRange } from '../time/range';

export interface BackgroundBand {
    key: string;
    item: CalendarItem;
    /** En tanto por ciento de `span`. */
    from: number;
    size: number;
}

export function backgroundsIn(items: readonly CalendarItem[], span: DateRange, resourceId?: string): BackgroundBand[] {
    const length = span.end - span.start;
    return items.flatMap((item) => {
        if (item.display !== 'background') return [];
        // Sin recurso vale para todos.
        if (resourceId !== undefined && item.resourceIds.length && !item.resourceIds.includes(resourceId)) return [];
        const part = intersect(item, span);
        return part ? [{ key: item.key, item, from: ((part.start - span.start) / length) * 100, size: ((part.end - part.start) / length) * 100 }] : [];
    });
}
