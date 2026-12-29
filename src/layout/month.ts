import { placeable, type CalendarItem } from '../data/events';
import type { EventCompare } from '../data/order';
import { opensOn, type HoursBlock } from '../time/hours';
import { startOfDay, weekdayOf, type Marker } from '../time/marker';
import { contains } from '../time/range';
import { weekNumber, type ViewRange, type WeekRules } from '../time/view';
import { placeDayRow, type DayRowOptions } from './day-row';
import { sliceDays, toSources, type DaySegment } from './days';

export interface MonthCell {
    date: Marker;
    isToday: boolean;
    isPast: boolean;
    /** De otro mes. */
    isOther: boolean;
    /** De otro mes, y sus eventos no se enseñan. */
    isDisabled: boolean;
    /** Cerrado todo el día. */
    isClosed: boolean;
    hidden: CalendarItem[];
    all: CalendarItem[];
}

export interface DaySlice {
    key: string;
    item: CalendarItem;
    start: number;
    end: number;
    row: number;
    isStart: boolean;
    isEnd: boolean;
    isSlice: boolean;
    /** `dot`: punto y hora, para uno con hora de un solo día. */
    look: 'bar' | 'dot';
}

export interface MonthWeek {
    cells: MonthCell[];
    slices: DaySlice[];
    rowCount: number;
    weekNumber: number | null;
}

export interface MonthLayout {
    kind: 'month';
    columns: number;
    weeks: MonthWeek[];
}

export interface MonthOptions extends DayRowOptions {
    compare: EventCompare;
    nextDayThreshold?: number;
    weekNumbers?: WeekRules | null;
    hours?: readonly HoursBlock[];
}

export function lookOf({ item, start, end, isStart, isEnd }: DaySegment): DaySlice['look'] {
    if (item.display === 'block') return 'bar';
    if (item.display === 'list-item') return 'dot';
    return !item.allDay && end - start === 1 && isStart && isEnd ? 'dot' : 'bar';
}

export function layoutMonth(range: ViewRange, items: readonly CalendarItem[], now: Marker, options: MonthOptions): MonthLayout {
    const { compare, nextDayThreshold = 0, weekNumbers, hours = [] } = options;
    const { days } = range;
    // Con días ocultos la semana es más corta: acaba donde se repite el primer día.
    const repeated = days.findIndex((day, index) => index > 0 && weekdayOf(day) === weekdayOf(days[0]!));
    const columns = repeated > 0 ? repeated : Math.max(1, days.length);
    const rows: Marker[][] = [];
    for (let i = 0; i < days.length; i += columns) rows.push(days.slice(i, i + columns));

    const today = startOfDay(now);
    const shown = placeable(items);
    const weeks = rows.map((row): MonthWeek => {
        const segments = shown.map((item) => sliceDays(item, row, range.active, nextDayThreshold)).filter((segment) => segment !== null);
        const placed = placeDayRow(toSources(segments, compare), row.length, options);
        return {
            rowCount: placed.rowCount,
            weekNumber: weekNumbers && rows.length > 1 ? weekNumber(row[0]!, weekNumbers) : null,
            slices: placed.slices.map(({ payload, ...slice }) => ({ ...slice, item: payload.item, look: lookOf(payload) })),
            cells: row.map((date, column): MonthCell => {
                const isDisabled = !contains(range.active, date);
                const { hidden, all } = placed.cells[column]!;
                return {
                    date,
                    isToday: date === today,
                    isPast: date < today,
                    isOther: !contains(range.current, date),
                    isDisabled,
                    isClosed: hours.length > 0 && !isDisabled && !opensOn(hours, date),
                    hidden: hidden.map(({ item }) => item),
                    all: all.map(({ item }) => item),
                };
            }),
        };
    });
    return { kind: 'month', columns, weeks };
}
