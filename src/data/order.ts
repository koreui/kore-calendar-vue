/** Quién va antes cuando dos eventos compiten por el sitio. */
import type { CalendarItem } from './events';

export const DEFAULT_ORDER = 'start,-duration,allDay,title';

export type EventCompare = (a: CalendarItem, b: CalendarItem) => number;

function valueOf(item: CalendarItem, field: string): unknown {
    switch (field) {
        case 'start': return item.start;
        case 'end': return item.end;
        case 'duration': return item.end - item.start;
        case 'allDay': return Number(item.allDay);
        case 'title': return item.event.title;
        case 'id': return String(item.event.id);
        default: return (item.event.meta as Record<string, unknown> | null | undefined)?.[field];
    }
}

/** Campos separados por comas; con `-` delante, al revés. Uno desconocido se busca en `meta`. */
export function eventOrder(spec: string = DEFAULT_ORDER, locale?: string): EventCompare {
    const { compare } = new Intl.Collator(locale);
    const fields = spec.split(',').map((part) => part.trim()).filter(Boolean).map((part) => ({
        field: part.replace(/^[-+]/, ''),
        direction: part.startsWith('-') ? -1 : 1,
    }));
    return (a, b) => {
        for (const { field, direction } of fields) {
            const [x, y] = [valueOf(a, field), valueOf(b, field)];
            // Lo que no tiene valor va al final, también al revés.
            if (x == null || y == null) {
                if (x == null && y == null) continue;
                return x == null ? 1 : -1;
            }
            const result = typeof x === 'number' && typeof y === 'number' ? x - y : compare(String(x), String(y));
            if (result) return result * direction;
        }
        return 0;
    };
}
