import { describe, expect, it, vi } from 'vitest';
import { coveredDays, readEvents } from '../src/data/events';
import { eventOrder } from '../src/data/order';
import { readResources } from '../src/data/resources';
import { gapsOf, openIntervals, parseHours, parseTime } from '../src/time/hours';
import { addMonths, DAY, formatDate, formatMarker, parseMarker, secondsOfDay, weekdayOf } from '../src/time/marker';
import { viewRange, VIEW_DEFAULTS } from '../src/time/view';

const at = (text: string) => parseMarker(text)!;

describe('horas de pared', () => {
    it.each(['2026-10-12 09:05:07', '1969-12-31 23:59:59', '0099-03-01 00:00:00', '2024-02-29 12:00:00', '9999-12-31 00:00:00'])('va y vuelve: %s', (text) => {
        expect(formatMarker(at(text))).toBe(text);
    });

    it('admite la T, los minutos sin segundos y las fracciones', () => {
        expect(at('2026-10-12T09:05')).toBe(at('2026-10-12 09:05:00'));
        expect(at('2026-10-12T09:05:00.123')).toBe(at('2026-10-12 09:05:00'));
    });

    it.each(['2026-02-30', '2026-13-01', '2026-10-12 24:00', '2026-10-12T09:00Z', '2026-10-12T09:00+02:00', '12/10/2026', ''])('no se inventa «%s»', (text) => {
        expect(parseMarker(text)).toBeNull();
    });

    it('sabe el día de la semana y la hora antes de 1970', () => {
        expect(weekdayOf(at('1969-12-28 23:00'))).toBe(0);
        expect(secondsOfDay(at('1969-12-28 23:00'))).toBe(23 * 3600);
    });

    it('sumar meses no se pasa al siguiente y conserva la hora', () => {
        expect(formatMarker(addMonths(at('2026-01-31 08:30'), 1))).toBe('2026-02-28 08:30:00');
        expect(formatDate(addMonths(at('2026-01-15'), -13))).toBe('2024-12-15');
    });
});

describe('eventos', () => {
    it('sabe si es de día completo y le pone final', () => {
        const [day, timed, backwards] = readEvents([
            { id: 1, title: 'a', start: '2026-10-12' },
            { id: 2, title: 'b', start: '2026-10-12 09:00' },
            { id: 3, title: 'c', start: '2026-10-12 09:00', end: '2026-10-12 08:00' },
        ]);
        expect(day).toMatchObject({ allDay: true, end: at('2026-10-13'), key: `1:${at('2026-10-12')}` });
        expect(timed).toMatchObject({ allDay: false, end: at('2026-10-12 10:00') });
        expect(backwards!.end).toBe(at('2026-10-12 10:00'));
    });

    it('salta los que no se entienden y los repetidos, y dice por qué', () => {
        const onSkip = vi.fn();
        const items = readEvents([
            { id: 1, title: 'a', start: 'mañana' },
            { id: 2, title: 'b', start: '2026-10-12', end: '2026-10-12T10:00Z' },
            { id: 3, title: 'c', start: '2026-10-12' },
            { id: 3, title: 'c otra vez', start: '2026-10-12' },
        ], undefined, onSkip);
        expect(items.map(({ event }) => event.title)).toEqual(['c']);
        expect(onSkip.mock.calls.map(([, reason]) => reason)).toEqual([
            'no entiendo su inicio, «mañana»',
            'no entiendo su final, «2026-10-12T10:00Z»',
            `la clave «3:${at('2026-10-12')}» está repetida`,
        ]);
    });

    it('acabar de madrugada no ocupa el día siguiente si se pide', () => {
        const [party] = readEvents([{ id: 1, title: 'fiesta', start: '2026-10-12 22:00', end: '2026-10-13 02:00' }]);
        expect(coveredDays(party!)).toEqual({ start: at('2026-10-12'), end: at('2026-10-14') });
        expect(coveredDays(party!, 6 * 3600)).toEqual({ start: at('2026-10-12'), end: at('2026-10-13') });
    });

    it('ordena por un dato propio, y lo que no lo tiene va al final en los dos sentidos', () => {
        const items = readEvents([1, 2, 3].map((id) => ({ id, title: 'x', start: '2026-10-12', meta: id === 1 ? {} : { peso: id } })));
        const ids = (spec: string) => [...items].sort(eventOrder(spec)).map(({ event }) => event.id);
        expect(ids('peso')).toEqual([2, 3, 1]);
        expect(ids('-peso')).toEqual([3, 2, 1]);
    });
});

describe('recursos', () => {
    it('cada uno detrás de su padre, con los números bien ordenados', () => {
        const nodes = readResources([
            { id: 'b', title: 'Sala 10' }, { id: 'a', title: 'Sala 2' }, { id: 'a1', title: 'Mesa', parentId: 'a' }, { id: 'z', title: 'Zeta', order: 1 },
        ], 'es');
        expect(nodes.map(({ id, depth }) => [id, depth])).toEqual([['z', 0], ['a', 0], ['a1', 1], ['b', 0]]);
    });

    it('un id numérico y el mismo en texto son el mismo', () => {
        const onProblem = vi.fn();
        expect(readResources([{ id: 1, title: 'a' }, { id: '1', title: 'b' }, { id: 2, title: 'c', parentId: '1' }], 'es', onProblem).map(({ id }) => id)).toEqual(['1', '2']);
        expect(onProblem).toHaveBeenCalledOnce();
    });

    it('no pierde ninguno por un padre que falta o por un ciclo', () => {
        const onProblem = vi.fn();
        const nodes = readResources([
            { id: 1, title: 'uno', parentId: 2 }, { id: 2, title: 'dos', parentId: 1 }, { id: 3, title: 'tres', parentId: 99 }, { id: 4, title: 'cuatro', parentId: 4 },
        ], 'es', onProblem);
        expect(nodes.map(({ id }) => id).sort()).toEqual(['1', '2', '3', '4']);
        expect(onProblem).toHaveBeenCalledTimes(3);
    });
});

describe('horario', () => {
    it('un turno de noche entra en el día siguiente', () => {
        const night = parseHours({ daysOfWeek: [1], startTime: '22:00', endTime: '30:00' });
        const tuesday = { start: at('2026-10-13'), end: at('2026-10-14') };
        expect(openIntervals(night, tuesday)).toEqual([{ start: at('2026-10-13'), end: at('2026-10-13 06:00') }]);
        expect(gapsOf(tuesday, openIntervals(night, tuesday))).toEqual([{ start: at('2026-10-13 06:00'), end: at('2026-10-14') }]);
    });

    it('sin horario está siempre abierto', () => {
        const day = { start: at('2026-10-11'), end: at('2026-10-12') };
        expect(openIntervals(parseHours(false), day)).toEqual([day]);
        expect(openIntervals(parseHours([]), day)).toEqual([day]);
        expect(openIntervals(parseHours(true), day)).toEqual([]);
    });

    it('avisa de una hora mal escrita', () => {
        expect(parseTime('26:00')).toBe(26 * 3600);
        expect(parseTime('-02:00')).toBe(-7200);
        expect(() => parseTime('8am')).toThrow('Hora no válida');
        expect(() => parseHours({ startTime: '18:00', endTime: '09:00' })).toThrow('Horario no válido');
    });
});

describe('rango de una vista', () => {
    it('ocultar los siete días no deja la página colgada ni en blanco', () => {
        expect(viewRange('day', at('2026-10-12'), { ...VIEW_DEFAULTS, hiddenDays: [0, 1, 2, 3, 4, 5, 6] }).days).toEqual([at('2026-10-12')]);
    });

    it('siempre avanza y se puede volver', () => {
        for (let day = at('2026-01-01'); day < at('2027-01-01'); day += DAY) {
            for (const view of ['month', 'week', 'day'] as const) {
                const options = { ...VIEW_DEFAULTS, hiddenDays: [0, 6] };
                const range = viewRange(view, day, options);
                expect(viewRange(view, range.next, options).previous).toBe(viewRange(view, day, options).unit === 'day' ? range.date : range.current.start);
            }
        }
    });
});
