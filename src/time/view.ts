/** Qué días enseña cada vista. El servidor lo calcula igual: los dos pasan `fixtures/views.json`. */
import { addDays, addMonths, DAY, markerOf, startOfDay, startOfMonth, weekdayOf, yearOf, type Marker } from './marker';
import { daysFrom, eachDay, intersect, type DateRange } from './range';

export const KORE_CALENDAR_VIEWS = [
    'month', 'week', 'day', 'list', 'resource-week', 'resource-day', 'timeline-day', 'timeline-week', 'timeline-month',
] as const;

export type KoreCalendarView = (typeof KORE_CALENDAR_VIEWS)[number];

type Unit = 'day' | 'week' | 'month';

const UNITS: Record<KoreCalendarView, Unit> = {
    month: 'month',
    week: 'week',
    day: 'day',
    list: 'week',
    'resource-week': 'week',
    'resource-day': 'day',
    'timeline-day': 'day',
    'timeline-week': 'week',
    'timeline-month': 'month',
};

export interface WeekRules {
    /** 0 es domingo. */
    firstDay: number;
    /** `iso`: la semana 1 es la del primer jueves. `january`: la del 1 de enero. */
    numbering: 'iso' | 'january';
}

export const startOfWeek = (day: Marker, firstDay: number): Marker => addDays(startOfDay(day), -((weekdayOf(day) - firstDay + 7) % 7));

export function weekNumber(day: Marker, { firstDay, numbering }: WeekRules): number {
    const week = startOfWeek(day, firstDay);
    if (numbering === 'iso') {
        // El número de una semana es el de su jueves, empiece en el día que empiece.
        const thursday = addDays(week, (4 - weekdayOf(week) + 7) % 7);
        return Math.floor((thursday - markerOf(yearOf(thursday), 1, 1)) / DAY / 7) + 1;
    }
    // Si la semana acaba en otro año, es la que contiene su 1 de enero.
    const first = startOfWeek(markerOf(yearOf(addDays(week, 6)), 1, 1), firstDay);
    return (week - first) / DAY / 7 + 1;
}

export interface ViewOptions {
    week: WeekRules;
    /** 0 es domingo. */
    hiddenDays: readonly number[];
    /** El mes ocupa siempre seis semanas. */
    fixedWeeks: boolean;
    /** Los eventos de los días de relleno de un mes. */
    showNonCurrentDates: boolean;
}

export const VIEW_DEFAULTS: ViewOptions = {
    week: { firstDay: 1, numbering: 'iso' },
    hiddenDays: [],
    fixedWeeks: true,
    showNonCurrentDates: true,
};

export interface ViewRange {
    view: KoreCalendarView;
    unit: Unit;
    date: Marker;
    /** El mes, la semana o el día que se pidió. */
    current: DateRange;
    /** Lo que se pinta: en un mes, también los días de relleno. */
    render: DateRange;
    /** Donde se ven eventos. */
    active: DateRange;
    /** Los días que se pintan, sin los ocultos. */
    days: Marker[];
    previous: Marker;
    next: Marker;
}

export function viewRange(view: KoreCalendarView, at: Marker, options: ViewOptions = VIEW_DEFAULTS): ViewRange {
    const { week: { firstDay }, fixedWeeks, showNonCurrentDates } = options;
    // Ocultar los siete días no dejaría nada que enseñar.
    const hidden = new Set(options.hiddenDays);
    const isHidden = (day: Marker) => hidden.size < 7 && hidden.has(weekdayOf(day));
    const skipHidden = (day: Marker, direction: 1 | -1) => {
        while (isHidden(day)) day = addDays(day, direction);
        return day;
    };

    const unit = UNITS[view];
    const date = unit === 'day' ? skipHidden(startOfDay(at), 1) : startOfDay(at);
    const month = startOfMonth(date);
    const current = unit === 'day'
        ? daysFrom(date, 1)
        : unit === 'week' ? daysFrom(startOfWeek(date, firstDay), 7) : { start: month, end: addMonths(month, 1) };

    const render = { ...current };
    if (view === 'month') {
        render.start = startOfWeek(current.start, firstDay);
        render.end = fixedWeeks ? addDays(render.start, 42) : addDays(startOfWeek(addDays(current.end, -1), firstDay), 7);
    }
    while (render.start < render.end && isHidden(render.start)) render.start = addDays(render.start, 1);
    while (render.start < render.end && isHidden(addDays(render.end, -1))) render.end = addDays(render.end, -1);

    const step = (direction: 1 | -1) => {
        if (unit === 'day') return skipHidden(addDays(date, direction), direction);
        return unit === 'week' ? addDays(current.start, 7 * direction) : addMonths(current.start, direction);
    };
    return {
        view,
        unit,
        date,
        current,
        render,
        active: showNonCurrentDates ? render : intersect(render, current) ?? render,
        days: eachDay(render).filter((day) => !isHidden(day)),
        previous: step(-1),
        next: step(1),
    };
}
