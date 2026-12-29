/** Fechas y horas en el idioma de la vista. */
import { addDays, DAY, type Marker } from './time/marker';
import type { ViewRange } from './time/view';

/** Cada formato son opciones de `Intl.DateTimeFormat`. */
export interface KoreCalendarFormats {
    monthTitle: Intl.DateTimeFormatOptions;
    weekTitle: Intl.DateTimeFormatOptions;
    dayTitle: Intl.DateTimeFormatOptions;
    /** La cabecera de una columna. Sin decirlo, `weekday` y `dayNumber`: `lun 12`. */
    dayHeader: Intl.DateTimeFormatOptions;
    /** El día entero, como lo lee un lector de pantalla. */
    dayLong: Intl.DateTimeFormatOptions;
    weekday: Intl.DateTimeFormatOptions;
    dayNumber: Intl.DateTimeFormatOptions;
    time: Intl.DateTimeFormatOptions;
}

const LONG: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

export const FORMATS: KoreCalendarFormats = {
    monthTitle: { month: 'long', year: 'numeric' },
    weekTitle: { day: 'numeric', month: 'short', year: 'numeric' },
    dayTitle: LONG,
    dayHeader: { weekday: 'short', day: 'numeric' },
    dayLong: LONG,
    weekday: { weekday: 'short' },
    dayNumber: { day: 'numeric' },
    time: { hour: 'numeric', minute: '2-digit' },
};

/** Node y cada navegador ponen sus espacios, y sin igualarlos la página no hidrata bien: `12–18 oct` y `12 – 18 oct`. */
const plain = (text: string): string => text.replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/\s*–\s*/g, ' – ');

export interface CalendarFormatter {
    format(at: Marker, name: keyof KoreCalendarFormats): string;
    time(at: Marker): string;
    timeRange(start: Marker, end: Marker): string;
    /** Como `timeRange`, con los días si dura uno o más: `mar 15:00 – vie 11:00`. */
    span(start: Marker, end: Marker): string;
    /** Con mayúscula: encabeza algo. */
    heading(at: Marker, name: keyof KoreCalendarFormats): string;
    title(range: ViewRange): string;
}

export function createFormatter(locale: string, formats: Partial<KoreCalendarFormats> = {}): CalendarFormatter {
    const made = new Map<string, Intl.DateTimeFormat>();
    const get = (name: keyof KoreCalendarFormats): Intl.DateTimeFormat => {
        let format = made.get(name);
        // Un `Marker` son segundos de pared: se escriben como si fueran UTC.
        if (!format) made.set(name, format = new Intl.DateTimeFormat(locale, { ...(formats[name] ?? FORMATS[name]), timeZone: 'UTC' }));
        return format;
    };
    const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    const format: CalendarFormatter['format'] = (at, name) => {
        // En inglés, unos dicen `Mon 12` y otros `12 Mon`.
        if (name === 'dayHeader' && !formats.dayHeader) return `${format(at, 'weekday')} ${format(at, 'dayNumber')}`;
        // Con un `Date` y no con el número: el reloj falso de Playwright lee un 0 como «ahora».
        const text = plain(get(name).format(new Date(at * 1000)));
        // Firefox escribe `09:00` donde los demás ponen `9:00`.
        return name === 'time' && !formats.time ? text.replace(/^0(?=\d)/, '') : text;
    };
    const time = (at: Marker) => format(at, 'time');
    const heading: CalendarFormatter['heading'] = (at, name) => capitalize(format(at, name));
    return {
        format,
        time,
        timeRange: (start, end) => `${time(start)} – ${time(end)}`,
        span(start, end) {
            if (end - start < DAY) return `${time(start)} – ${time(end)}`;
            // De una semana o más, el día de la semana se repetiría.
            const day = end - start < 7 * DAY ? 'weekday' : 'dayHeader';
            return `${format(start, day)} ${time(start)} – ${format(end, day)} ${time(end)}`;
        },
        heading,
        title({ unit, current }) {
            if (unit === 'month') return heading(current.start, 'monthTitle');
            if (unit === 'day') return heading(current.start, 'dayTitle');
            return capitalize(plain(get('weekTitle').formatRange(current.start * 1000, addDays(current.end, -1) * 1000)));
        },
    };
}
