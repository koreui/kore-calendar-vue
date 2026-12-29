import { createKoreUi, KoreToaster } from '@kore-ui/vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive } from 'vue';
import { KoreCalendar } from '../src';
import { hitIn, selectBetween, type Lane } from '../src/interaction/lanes';
import { resolveRules } from '../src/interaction/rules';
import { parseMarker } from '../src/time/marker';

const eventos = [
    { id: 1, title: 'Daily', start: '2026-10-12 09:00', end: '2026-10-12 09:30' },
    { id: 2, title: 'Feria', start: '2026-10-13', end: '2026-10-16' },
    { id: 3, title: 'Taller', start: '2026-10-14 11:00', end: '2026-10-14 13:00', resourceIds: ['a'] },
    { id: 4, title: 'Fijo', start: '2026-10-15 09:00', end: '2026-10-15 10:00', canMove: false, canResize: false },
];
const recursos = [{ id: 'a', title: 'Sala A' }, { id: 'b', title: 'Sala B' }];

let wrapper: VueWrapper | undefined;
let props: Record<string, any>;
/** Con su padre, que acepta los eventos nuevos, y los avisos. */
function montar(own: Record<string, unknown> = {}) {
    props = reactive({ events: eventos, date: '2026-10-14', now: '2026-10-14 10:30', view: 'week', rules: { editable: true }, 'onUpdate:events': (e: unknown) => (props.events = e), onChange: vi.fn(), onSelect: vi.fn(), onActionError: vi.fn(), onEventClick: vi.fn(), ...own });
    const Padre = defineComponent({ render: () => [h(KoreCalendar as any, props), h(KoreToaster)] });
    wrapper = mount(Padre, { attachTo: document.body, global: { plugins: [createKoreUi()] } });
}
const evento = (titulo: string) => [...document.querySelectorAll<HTMLElement>('[data-kore-event]')].find((el) => el.textContent!.includes(titulo))!;
const tecla = async (el: Element, ...teclas: string[]) => {
    for (const t of teclas) {
        const [mayus, key] = t.startsWith('+') ? [true, t.slice(1)] : [false, t];
        el.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: mayus, bubbles: true, cancelable: true }));
        await nextTick();
        await nextTick();
    }
};
const agarrar = async (titulo: string, ...teclas: string[]) => {
    const el = evento(titulo);
    el.focus();
    await tecla(el, ' ', ...teclas);
};
const anuncio = () => document.querySelector('[aria-live=assertive]')!.textContent;
const cuando = (id: number) => {
    const { start, end } = props.events.find((e: any) => e.id === id);
    return [start, end];
};
const asentar = () => vi.waitFor(() => expect(document.querySelector('[data-kore-event][aria-busy]')).toBeNull());

beforeEach(() => vi.useRealTimers());
afterEach(() => {
    wrapper?.unmount();
    document.body.innerHTML = '';
});

describe('con el teclado', () => {
    it('agarra, mueve y suelta, y lo cuenta', async () => {
        montar();
        await agarrar('Daily');
        expect(anuncio()).toBe('Daily. Agarrado.');
        expect(evento('Daily').dataset.held).toBe('');
        await tecla(evento('Daily'), 'ArrowRight', 'ArrowDown');
        expect(anuncio()).toContain('«Daily» movido al martes, 13 de octubre de 2026, 9:30');
        expect(document.querySelectorAll('[data-kore-preview]')).toHaveLength(1);
        // Todavía no ha cambiado nada.
        expect(cuando(1)).toEqual(['2026-10-12 09:00', '2026-10-12 09:30']);
        await tecla(evento('Daily'), 'Enter');
        await asentar();
        expect(cuando(1)).toEqual(['2026-10-13 09:30', '2026-10-13 10:00']);
        expect(props.onChange.mock.calls[0][0]).toMatchObject({
            type: 'move', start: '2026-10-13 09:30', end: '2026-10-13 10:00', allDay: false,
            request: { action: 'move', key: '1:1791795600', start: '2026-10-13 09:30:00', allDay: false, resourceId: null, fromResourceId: null },
        });
        expect(document.querySelector('[data-kore-preview]')).toBeNull();
        await vi.waitFor(() => expect(document.activeElement).toBe(evento('Daily')));
        // Intro y Espacio eran del gesto, no un clic.
        expect(props.onEventClick).not.toHaveBeenCalled();
    });

    it('Escape y salir del evento lo dejan donde estaba', async () => {
        montar();
        await agarrar('Daily', 'ArrowRight', 'Escape');
        expect(anuncio()).toBe('Cancelado.');
        expect(document.querySelector('[data-kore-preview]')).toBeNull();
        await agarrar('Daily', 'ArrowRight');
        evento('Taller').focus();
        await nextTick();
        expect(document.querySelector('[data-kore-preview]')).toBeNull();
        expect(cuando(1)).toEqual(['2026-10-12 09:00', '2026-10-12 09:30']);
    });

    it('Mayúsculas y flechas cambian el final, y nunca por debajo de un paso', async () => {
        montar();
        await agarrar('Taller', '+ArrowDown', '+ArrowDown');
        expect(anuncio()).toContain('«Taller» ahora termina miércoles, 14 de octubre de 2026, 14:00');
        await tecla(evento('Taller'), 'Enter');
        await asentar();
        expect(cuando(3)).toEqual(['2026-10-14 11:00', '2026-10-14 14:00']);
        await agarrar('Taller', ...Array(9).fill('+ArrowUp'), 'Enter');
        await asentar();
        expect(cuando(3)).toEqual(['2026-10-14 11:00', '2026-10-14 11:30']);
        await agarrar('Feria', '+ArrowLeft', 'Enter');
        await asentar();
        expect(cuando(2)).toEqual(['2026-10-13', '2026-10-15']);
    });

    it('en el mes se anda por días y por semanas', async () => {
        montar({ view: 'month' });
        await agarrar('Daily', 'ArrowDown', 'ArrowLeft', 'Enter');
        await asentar();
        expect(cuando(1)).toEqual(['2026-10-18 09:00', '2026-10-18 09:30']);
        // Al mes le da igual el paso: conserva su minuto.
        props.events = [{ id: 1, title: 'Daily', start: '2026-10-12 09:10', end: '2026-10-12 09:30' }];
        await nextTick();
        await agarrar('Daily', 'ArrowRight', 'Enter');
        await asentar();
        expect(cuando(1)).toEqual(['2026-10-13 09:10', '2026-10-13 09:30']);
    });

    it('salta los días que no se enseñan', async () => {
        montar({ hiddenDays: [0, 6], events: [{ id: 1, title: 'Viernes', start: '2026-10-16 09:00', end: '2026-10-16 10:00' }] });
        await agarrar('Viernes', 'ArrowRight', 'Enter');
        await asentar();
        expect(cuando(1)[0]).toBe('2026-10-19 09:00');
    });

    it('en las vistas por recurso cambia de sala', async () => {
        montar({ view: 'resource-day', resources: recursos });
        await agarrar('Taller', 'ArrowRight');
        expect(anuncio()).toContain('Sala B');
        await tecla(evento('Taller'), 'Enter');
        await asentar();
        expect(props.events.find((e: any) => e.id === 3)).toMatchObject({ start: '2026-10-14 11:00', resourceIds: ['b'] });
        expect(anuncio()).toContain('11:00, Sala B');
        props.view = 'timeline-day';
        await nextTick();
        await agarrar('Taller', 'ArrowUp', 'ArrowRight', 'Enter');
        await asentar();
        expect(props.events.find((e: any) => e.id === 3)).toMatchObject({ start: '2026-10-14 11:30', resourceIds: ['a'] });
    });

    it('Intro sobre un día lo elige', async () => {
        montar({ view: 'month', rules: { creatable: true } });
        const celda = document.querySelector('[data-kore-calendar-cell="16"]')!;
        await tecla(celda, 'Enter');
        expect(props.onSelect).toHaveBeenCalledWith({ start: '2026-10-14', end: '2026-10-15', allDay: true, resourceId: null });
        expect(document.getElementById(celda.getAttribute('aria-describedby')!)!.textContent).toContain('Intro para crear');
        props.view = 'resource-day';
        props.resources = recursos;
        await nextTick();
        await tecla(document.querySelector('[data-kore-calendar-cell="1"]')!, 'Enter');
        expect(props.onSelect).toHaveBeenLastCalledWith({ start: '2026-10-14', end: '2026-10-15', allDay: true, resourceId: 'b' });
    });
});

describe('qué se puede', () => {
    it('de fábrica es de solo lectura, y cada evento puede decir otra cosa', async () => {
        montar({ rules: {}, onEventClick: undefined });
        expect(document.querySelector('[data-kore-lane], [data-movable], [data-kore-resize], [aria-live=assertive]')).toBeNull();
        props.events = [{ ...eventos[0], canMove: true }];
        await nextTick();
        expect(evento('Daily').dataset.movable).toBe('');
        expect(evento('Daily').getAttribute('role')).toBe('button');
        expect(document.getElementById(evento('Daily').getAttribute('aria-describedby')!)!.textContent).toContain('Espacio para mover');
        expect(document.querySelector('[data-kore-resize]')).toBeNull();
    });

    it('el que no se mueve no se agarra, y se sigue pudiendo pulsar', async () => {
        montar();
        await agarrar('Fijo');
        expect(document.querySelector('[data-kore-preview]')).toBeNull();
        expect(props.onEventClick).toHaveBeenCalledTimes(1);
        // En uno que se mueve, Intro lo abre y Espacio lo agarra.
        await tecla(evento('Daily'), 'Enter');
        expect(props.onEventClick).toHaveBeenCalledTimes(2);
    });

    it('avisa de que no cabe y dice por qué', async () => {
        montar({ rules: { editable: true, overlap: false, withinHours: true }, businessHours: { startTime: '09:00', endTime: '18:00' } });
        await agarrar('Daily', 'ArrowUp');
        expect(document.querySelector('[data-kore-preview]')!.hasAttribute('data-invalid')).toBe(true);
        expect(anuncio()).toContain('Fuera del horario laboral');
        await tecla(evento('Daily'), 'Enter');
        expect(props.onChange).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(document.body.textContent).toContain('No se pudo mover el evento'));
        expect(cuando(1)[0]).toBe('2026-10-12 09:00');
        await agarrar('Daily', 'ArrowRight', 'ArrowRight', 'ArrowRight');
        expect(anuncio()).toContain('Se solapa con «Feria»');
    });

    it('una fecha límite mal escrita se dice', () => {
        const base = { slotMinutes: 30, slotMin: 0, timedSeconds: 3600, allDayDays: 1 };
        expect(() => resolveRules({ validFrom: 'mañana' }, base)).toThrow('rules.validFrom');
        expect(resolveRules({ snapMinutes: 15 }, base).snap).toBe(900);
    });
});

describe('guardar', () => {
    const promesa = () => {
        let ok!: () => void, mal!: (e: unknown) => void;
        const espera = new Promise<void>((a, b) => ([ok, mal] = [a, b]));
        return { espera, ok, mal };
    };

    it('se queda donde se suelta mientras se guarda, y vuelve si falla', async () => {
        const p = promesa();
        const action = vi.fn(() => p.espera);
        montar({ view: 'month', action });
        await agarrar('Daily', 'ArrowRight', 'Enter');
        const celda = () => evento('Daily').closest('[role=cell]')!.querySelector('.sr-only')!.textContent;
        expect(celda()).toContain('martes, 13');
        expect(evento('Daily').getAttribute('aria-busy')).toBe('true');
        expect(cuando(1)[0]).toBe('2026-10-12 09:00');
        // Mientras, no se puede volver a coger.
        await agarrar('Daily');
        expect(document.querySelector('[data-kore-preview]')).toBeNull();
        p.mal(new Error('El cliente está de vacaciones'));
        await asentar();
        expect(celda()).toContain('lunes, 12');
        await vi.waitFor(() => expect(document.body.textContent).toContain('El cliente está de vacaciones'));
        expect(props.onActionError).toHaveBeenCalledTimes(1);
    });

    it('los guarda de uno en uno y en orden', async () => {
        const p = promesa();
        const action = vi.fn((_: any): unknown => action.mock.calls.length === 1 ? p.espera : undefined);
        montar({ action });
        await agarrar('Daily', 'ArrowDown', 'Enter');
        await agarrar('Taller', 'ArrowDown', 'Enter');
        await nextTick();
        expect(action).toHaveBeenCalledTimes(1);
        p.ok();
        await asentar();
        expect(action.mock.calls.map(([c]) => c.event.title)).toEqual(['Daily', 'Taller']);
        expect([cuando(1)[0], cuando(3)[0]]).toEqual(['2026-10-12 09:30', '2026-10-14 11:30']);
    });

    it('un rechazo de Rust se dice en el idioma del calendario', async () => {
        montar({ locale: 'en', action: () => Promise.reject(new Error('{"code":"overlap","title":"Board"}')) });
        await agarrar('Daily', 'ArrowDown', 'Enter');
        await vi.waitFor(() => expect(document.body.textContent).toContain('Overlaps with “Board”'));
    });

    it('en una serie pregunta a qué alcanza', async () => {
        const action = vi.fn();
        montar({ action, events: [{ id: 7, key: '7:1', title: 'Semanal', start: '2026-10-12 09:00', end: '2026-10-12 10:00', recurring: true }] });
        await agarrar('Semanal', 'ArrowDown', 'Enter');
        await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).not.toBeNull());
        expect(document.body.textContent).toContain('Mover un evento recurrente');
        const boton = (t: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === t)!;
        boton('Este y los siguientes').click();
        await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(1));
        expect((action.mock.calls[0] as any)[0].request).toMatchObject({ key: '7:1', scope: 'following' });
        await asentar();
        await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
        // Cancelar lo deja como estaba.
        await agarrar('Semanal', 'ArrowDown', 'Enter');
        await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).not.toBeNull());
        boton('Cancelar').click();
        await asentar();
        expect(action).toHaveBeenCalledTimes(1);
    });

    it('se puede deshacer', async () => {
        montar({ undoable: true });
        await agarrar('Daily', 'ArrowRight', 'Enter');
        await asentar();
        expect(cuando(1)[0]).toBe('2026-10-13 09:00');
        await vi.waitFor(() => expect([...document.querySelectorAll('button')].some((b) => b.textContent!.trim() === 'Deshacer')).toBe(true));
        [...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Deshacer')!.click();
        await vi.waitFor(() => expect(cuando(1)).toEqual(['2026-10-12 09:00', '2026-10-12 09:30']));
        expect(props.onChange.mock.calls[1][0]).toMatchObject({ type: 'undo', request: { action: 'undo' } });
    });

    it('conserva la forma en que estaba escrito', async () => {
        montar({ resources: [{ id: 1, title: 'Uno' }, { id: 2, title: 'Dos' }], view: 'timeline-day', events: [{ id: 'x', title: 'Suelto', start: '2026-10-14 09:00', resourceIds: [1], meta: { a: 1 } }] });
        // Sin `order` van por título: «Dos» está encima de «Uno».
        await agarrar('Suelto', 'ArrowUp', 'Enter');
        await asentar();
        // Sigue sin final, y el recurso, siendo un número.
        expect(props.events[0]).toEqual({ id: 'x', title: 'Suelto', start: '2026-10-14 09:00', resourceIds: [2], meta: { a: 1 } });
    });
});

describe('asas', () => {
    it('cada evento que se puede estirar tiene las suyas, por sus extremos', () => {
        const eventos = [{ id: 'largo', title: 'Largo', start: '2026-10-14 09:00', end: '2026-10-14 11:00', resourceIds: [1] }, { id: 'corto', title: 'Corto', start: '2026-10-14 12:00', end: '2026-10-14 12:15', resourceIds: [1] }];
        for (const view of ['week', 'timeline-day']) {
            montar({ view, resources: [{ id: 1, title: 'Uno' }], events: eventos });
            for (const { title } of eventos) {
                const evento = [...document.querySelectorAll<HTMLElement>('[data-kore-event]')].find((el) => el.textContent!.includes(title))!;
                expect([...evento.querySelectorAll<HTMLElement>('[data-kore-resize]')].map((asa) => asa.dataset.koreResize)).toEqual(['start', 'end']);
            }
            // En el corto, en su color y no al final del nombre.
            expect(document.querySelectorAll('.kore-calendar-event-grips [data-kore-resize]')).toHaveLength(view === 'week' ? 0 : 2);
            document.body.innerHTML = '';
        }
    });
});

describe('carriles', () => {
    const at = (t: string) => parseMarker(t)!;
    const caja = { left: 0, right: 100, top: 0, bottom: 100, width: 100, height: 100 } as DOMRect;
    const fila: Lane = { kind: 'timeline', start: at('2026-10-12'), end: at('2026-10-13'), step: 1800, resource: 'a' };

    it('el paso es el que hay debajo del puntero, también de derecha a izquierda y en los bordes', () => {
        expect(hitIn(fila, caja, 51, 0, false).at).toBe(at('2026-10-12 12:00'));
        expect(hitIn(fila, caja, 49, 0, true).at).toBe(at('2026-10-12 12:00'));
        expect(hitIn(fila, caja, 500, 0, false).at).toBe(at('2026-10-12 23:30'));
        expect(hitIn(fila, caja, -5, 0, false).at).toBe(at('2026-10-12'));
    });

    it('elegir hacia atrás da el mismo hueco', () => {
        const [a, b] = [hitIn(fila, caja, 25, 0, false), hitIn(fila, caja, 50, 0, false)];
        expect(selectBetween(a, b)).toEqual(selectBetween(b, a));
        expect(selectBetween(a, b)).toMatchObject({ start: at('2026-10-12 06:00'), end: at('2026-10-12 12:30'), allDay: false, resource: 'a' });
    });
});
