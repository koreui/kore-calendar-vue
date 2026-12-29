/**
 * Una hora de pared: los segundos que marcaría un reloj sin zona ni cambios de hora desde
 * 1970. Ningún día mide 23 ni 25 horas, así que colocar es sumar y restar.
 */
export type Marker = number;

export const MINUTE = 60;
export const HOUR = 3600;
export const DAY = 86_400;

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

/** El resto siempre positivo, también antes de 1970. */
const mod = (value: number, by: number) => ((value % by) + by) % by;

const dateOf = (at: Marker) => new Date(at * 1000);

export function markerOf(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Marker {
    const date = new Date(0);
    // `Date.UTC` lee el año 99 como 1999.
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute, second);
    return date.getTime() / 1000;
}

/** `2026-10-12` o `2026-10-12 09:00[:00]`. Con zona, si no existe o si no es texto, da `null`. */
export function parseMarker(text: unknown): Marker | null {
    const match = typeof text === 'string' ? PATTERN.exec(text.trim()) : null;
    if (!match) return null;
    const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0)) as [number, number, number, number, number, number];
    if (hour > 23 || minute > 59 || second > 59) return null;
    const at = markerOf(year, month, day, hour, minute, second);
    // El 31 de febrero saltaría a marzo.
    return monthOf(at) === month && dayOf(at) === day ? at : null;
}

const pad = (value: number, size = 2) => String(value).padStart(size, '0');

export const formatDate = (at: Marker): string => `${pad(yearOf(at), 4)}-${pad(monthOf(at))}-${pad(dayOf(at))}`;

/** `2026-10-12 09:00:00`: lo mismo que manda y espera el servidor. */
export function formatMarker(at: Marker): string {
    const seconds = secondsOfDay(at);
    return `${formatDate(at)} ${pad(Math.floor(seconds / HOUR))}:${pad(Math.floor((seconds % HOUR) / MINUTE))}:${pad(seconds % MINUTE)}`;
}

export const yearOf = (at: Marker): number => dateOf(at).getUTCFullYear();
/** De 1 a 12. */
export const monthOf = (at: Marker): number => dateOf(at).getUTCMonth() + 1;
export const dayOf = (at: Marker): number => dateOf(at).getUTCDate();
/** 0 es domingo. */
export const weekdayOf = (at: Marker): number => mod(Math.floor(at / DAY) + 4, 7);
export const secondsOfDay = (at: Marker): number => mod(at, DAY);

export const startOfDay = (at: Marker): Marker => at - secondsOfDay(at);
export const startOfMonth = (at: Marker): Marker => markerOf(yearOf(at), monthOf(at), 1);
export const addDays = (at: Marker, days: number): Marker => at + days * DAY;

/** El 31 de enero más un mes es el último día de febrero. */
export function addMonths(at: Marker, months: number): Marker {
    const index = yearOf(at) * 12 + (monthOf(at) - 1) + months;
    const year = Math.floor(index / 12);
    const month = mod(index, 12) + 1;
    const last = dayOf(markerOf(year, month + 1, 0));
    return markerOf(year, month, Math.min(dayOf(at), last)) + secondsOfDay(at);
}

/** Días de calendario de una a otra, sin mirar la hora. */
export const daysBetween = (from: Marker, to: Marker): number => (startOfDay(to) - startOfDay(from)) / DAY;
