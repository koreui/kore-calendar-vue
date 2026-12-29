/** La hora actual, de pared, en la zona del calendario. */
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, shallowRef, watch, type ShallowRef } from 'vue';
import { markerOf, MINUTE, parseMarker, type Marker } from '../time/marker';

const PARTS = ['year', 'month', 'day', 'hour', 'minute'] as const;

/** Sin zona, la del navegador. */
export function wallClock(at: number, timezone?: string): Marker {
    if (!timezone) {
        const date = new Date(at);
        return markerOf(date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes());
    }
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone, calendar: 'gregory', numberingSystem: 'latn', hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    }).formatToParts(at);
    const [year, month, day, hour, minute] = PARTS.map((type) => Number(parts.find((part) => part.type === type)?.value)) as [number, number, number, number, number];
    return markerOf(year, month, day, hour, minute);
}

/**
 * Se empieza por la que manda el servidor, para que la página hidrate igual. Después, con zona,
 * manda el reloj del navegador: al volver atrás, Inertia repite la hora que tenía la página.
 */
export function useNow(source: () => { now?: string; timezone?: string }): Readonly<ShallowRef<Marker>> {
    const clock = (timezone?: string): Marker | null => {
        try {
            return timezone ? wallClock(Date.now(), timezone) : null;
        } catch {
            if (process.env.NODE_ENV !== 'production') console.warn(`[kore-calendar] El navegador no conoce la zona «${timezone}».`);
            return null;
        }
    };

    const read = (elapsed = 0): Marker => {
        const { now, timezone } = source();
        const given = now ? parseMarker(now) : null;
        if (given === null) return clock(timezone) ?? wallClock(Date.now());
        return Math.floor((given + elapsed) / MINUTE) * MINUTE;
    };

    const now = shallowRef(read());
    let since = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = (): void => {
        now.value = clock(source().timezone) ?? read((Date.now() - since) / 1000);
        clearTimeout(timer);
        timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    const start = (): void => {
        since ||= Date.now();
        tick();
    };
    const stop = (): void => clearTimeout(timer);
    watch(() => [source().now, source().timezone], () => {
        if (!since) return;
        since = Date.now();
        tick();
    });
    onMounted(start);
    onActivated(start);
    onDeactivated(stop);
    onBeforeUnmount(stop);
    return now;
}
