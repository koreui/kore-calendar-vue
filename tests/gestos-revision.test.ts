/** Lo que encontró la revisión de los gestos. */
import { createKoreUi, KoreToaster } from '@kore-ui/vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive } from 'vue';
import { KoreCalendar } from '../src';
import { readEvents } from '../src/data/events';
import { scrollAtEdge } from '../src/interaction/edge-scroll';
import { stretchTo, type Hit, type Lane } from '../src/interaction/lanes';
import { resolveRules } from '../src/interaction/rules';
import { formatMarker, parseMarker } from '../src/time/marker';

const cita = (id: number, title: string, start: string, end: string, own = {}) => ({ id, title, start: `2026-10-${start}`, end: `2026-10-${end}`, ...own });
const recursos = [{ id: 'a', title: 'Sala A', group: 'Uno' }, { id: 'b', title: 'Sala B', group: 'Dos' }, { id: 'c', title: 'Sala C', group: 'Tres' }];

let wrapper: VueWrapper | undefined;
let props: Record<string, any>;
function montar(own: Record<string, unknown> = {}) {
    props = reactive({
        events: [cita(1, 'AA', '12 09:00', '12 10:00'), cita(2, 'BB', '14 11:00', '14 12:00')], ver: true,
        date: '2026-10-14', now: '2026-10-14 10:30', view: 'week', rules: { editable: true }, 'onUpdate:events': (e: unknown) => (props.events = e), onChange: vi.fn(), onSelect: vi.fn(), ...own,
    });
    wrapper = mount(defineComponent({ render: () => [props.ver && h(KoreCalendar as any, props), h(KoreToaster)] }), { attachTo: document.body, global: { plugins: [createKoreUi()] } });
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
    evento(titulo).focus();
    await tecla(evento(titulo), ' ', ...teclas);
};
const anuncio = () => document.querySelector('[aria-live=assertive]')!.textContent;
const previa = () => document.querySelector('[data-kore-preview]');
const de = (id: number) => props.events.find((e: any) => e.id === id);
const asentar = () => vi.waitFor(() => expect(document.querySelector('[data-kore-event][aria-busy]')).toBeNull());
const deshacer = () => [...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Deshacer');
const promesa = () => {
    let ok!: (v?: unknown) => void, mal!: (e: unknown) => void;
    const espera = new Promise<any>((a, b) => ([ok, mal] = [a, b]));
    return { espera, ok, mal };
};
/** Como `elementsFromPoint` y las medidas no existen en jsdom, el puntero siempre está sobre `carril`. */
let carril: { el: HTMLElement; y: number };
const apunta = (tipo: string, el: Element, y: number, x = 5) => {
    carril.y = y;
    el.dispatchEvent(Object.assign(new MouseEvent(tipo, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }), { pointerId: 1, pointerType: 'mouse' }));
};

beforeEach(() => {
    vi.useRealTimers();
    (document as any).elementsFromPoint = () => [carril.el];
});
afterEach(() => {
    wrapper?.unmount();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
});

describe('a mitad de un gesto', () => {
    it('otra lista, otras reglas o `loading` no lo cancelan', async () => {
        montar();
        await agarrar('AA', 'ArrowRight');
        props.rules = { editable: true };
        props.loading = true;
        props.events = props.events.map((e: object) => ({ ...e }));
        await nextTick();
        expect(previa()).not.toBeNull();
        await tecla(evento('AA'), 'Enter');
        await asentar();
        expect(de(1).start).toBe('2026-10-13 09:00');
    });

    it('cambiar de periodo sí, y se dice', async () => {
        montar();
        await agarrar('AA', 'ArrowRight');
        props.date = '2026-10-21';
        await nextTick();
        await vi.waitFor(() => expect(anuncio()).toBe('Cancelado.'));
        expect(previa()).toBeNull();
    });

    it('si el que se tiene agarrado se va de la vista, se suelta', async () => {
        montar();
        await agarrar('AA', 'ArrowRight');
        // Como Safari y Firefox, que no avisan.
        const calla = (event: Event) => event.stopImmediatePropagation();
        window.addEventListener('focusout', calla, true);
        props.events = [cita(1, 'AA', '28 09:00', '28 10:00', { key: evento('AA').dataset.koreEvent }), props.events[1]];
        await nextTick();
        window.removeEventListener('focusout', calla, true);
        await vi.waitFor(() => expect(anuncio()).toBe('Cancelado.'));
        await agarrar('BB', 'ArrowRight');
        expect(previa()).not.toBeNull();
    });

    it('cuenta con lo que se está guardando', async () => {
        const p = promesa();
        montar({ action: () => p.espera, rules: { editable: true, overlap: false }, view: 'month' });
        await agarrar('AA', 'ArrowRight', 'Enter');
        // El 12 ya está libre, y el 13, ocupado.
        await agarrar('BB', 'ArrowLeft');
        expect(previa()!.hasAttribute('data-invalid')).toBe(false);
        props.events[1] = cita(2, 'BB', '14 09:00', '14 10:00');
        props.events = [...props.events];
        await tecla(evento('BB'), 'Escape');
        await agarrar('BB', 'ArrowLeft');
        expect(anuncio()).toContain('Se solapa con «AA»');
        await tecla(evento('BB'), 'ArrowLeft');
        expect(previa()!.hasAttribute('data-invalid')).toBe(false);
        p.ok();
    });
});

describe('guardar', () => {
    it('deshacer dice de qué evento, y solo se ofrece para lo último', async () => {
        const esperas = [promesa(), promesa()];
        const action = vi.fn((_: any) => esperas[action.mock.calls.length - 1]?.espera);
        montar({ action, undoable: true });
        await agarrar('AA', 'ArrowRight', 'Enter');
        await agarrar('BB', 'ArrowRight', 'Enter');
        esperas[0]!.ok();
        await vi.waitFor(() => expect(de(1).start).toBe('2026-10-13 09:00'));
        expect(deshacer()).toBeUndefined();
        esperas[1]!.ok();
        await vi.waitFor(() => expect(deshacer()).toBeDefined());
        deshacer()!.click();
        await vi.waitFor(() => expect(action).toHaveBeenCalledTimes(3));
        expect(action.mock.calls[2]![0].request).toEqual({ action: 'undo', id: '2' });
    });

    it('el aviso de deshacer se va con otro cambio y al desmontar', async () => {
        montar({ undoable: true });
        await agarrar('AA', 'ArrowRight', 'Enter');
        await vi.waitFor(() => expect(deshacer()).toBeDefined());
        const p = promesa();
        props.action = () => p.espera;
        await nextTick();
        await agarrar('BB', 'ArrowRight', 'Enter');
        await vi.waitFor(() => expect(deshacer()).toBeUndefined());
        p.ok();
        await vi.waitFor(() => expect(deshacer()).toBeDefined());
        props.ver = false;
        await vi.waitFor(() => expect(deshacer()).toBeUndefined());
    });

    it('no pisa lo que `action` escribe en la lista', async () => {
        montar({ action: async () => {
            await Promise.resolve();
            props.events = [cita(1, 'AA', '13 09:00', '13 11:05')];
        } });
        await agarrar('AA', 'ArrowRight', 'Enter');
        await asentar();
        expect(de(1).end).toBe('2026-10-13 11:05');
    });

    it('una lista vieja que llega mientras tanto no deshace el cambio', async () => {
        const p = promesa();
        montar({ action: () => p.espera });
        await agarrar('AA', 'ArrowRight', 'Enter');
        props.events = props.events.map((e: object) => ({ ...e }));
        await nextTick();
        p.ok();
        await asentar();
        expect(de(1).start).toBe('2026-10-13 09:00');
    });

    it('si se corta a medias no dice que ha fallado', async () => {
        const onActionError = vi.fn();
        montar({ onActionError, action: () => Promise.reject(new DOMException('', 'AbortError')) });
        await agarrar('AA', 'ArrowRight', 'Enter');
        await asentar();
        expect(de(1).start).toBe('2026-10-12 09:00');
        expect(document.body.textContent).not.toContain('No se pudo');
        expect(onActionError).not.toHaveBeenCalled();
    });
});

describe('teclado', () => {
    it('el que solo se puede estirar se agarra, y las flechas lo estiran', async () => {
        montar({ events: [cita(1, 'AA', '12 09:00', '12 10:00', { canMove: false, canResize: true })] });
        expect(evento('AA').tabIndex).toBe(0);
        await agarrar('AA', 'ArrowDown', 'Enter');
        await asentar();
        expect([de(1).start, de(1).end]).toEqual(['2026-10-12 09:00', '2026-10-12 10:30']);
    });

    it('un final fuera de la rejilla llega a la línea de al lado', async () => {
        montar({ events: [cita(1, 'AA', '12 09:00', '12 09:15')] });
        await agarrar('AA', '+ArrowDown', 'Enter');
        await asentar();
        expect(de(1).end).toBe('2026-10-12 09:30');
    });

    it('al estirar también salta los días que no se enseñan', async () => {
        montar({ hiddenDays: [0, 6], events: [{ id: 1, title: 'AA', start: '2026-10-15', end: '2026-10-17' }], view: 'month' });
        await agarrar('AA', '+ArrowRight', 'Enter');
        await asentar();
        // El lunes entero.
        expect(de(1).end).toBe('2026-10-20');
    });

    it('no entra en un grupo plegado', async () => {
        montar({ view: 'timeline-day', resources: recursos, events: [cita(1, 'AA', '14 09:00', '14 10:00', { resourceIds: ['a'] })] });
        const orden = [...document.querySelectorAll<HTMLElement>('[data-kore-lane-resource]')].map((el) => el.dataset.koreLaneResource);
        const [origen, medio, ultimo] = orden;
        props.events = [cita(1, 'AA', '14 09:00', '14 10:00', { resourceIds: [origen] })];
        const grupo = recursos.find(({ id }) => id === medio)!.group;
        [...document.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')].find((b) => b.textContent!.includes(grupo))!.click();
        await nextTick();
        await agarrar('AA', 'ArrowDown', 'Enter');
        await asentar();
        expect(de(1).resourceIds).toEqual([ultimo]);
    });

    it('si se va de la vista, el foco se queda en el calendario', async () => {
        montar({ view: 'day', events: [cita(1, 'AA', '14 09:00', '14 10:00')] });
        await agarrar('AA', 'ArrowRight', 'Enter');
        await asentar();
        await vi.waitFor(() => expect(document.querySelector('.kore-calendar')!.contains(document.activeElement)).toBe(true));
    });
});

describe('puntero', () => {
    const columna = () => {
        const el = document.querySelector<HTMLElement>('[data-kore-lane^="time"]')!;
        el.getBoundingClientRect = () => ({ left: 0, right: 100, top: 0, bottom: 2400, width: 100, height: 2400 }) as DOMRect;
        carril = { el, y: 0 };
        return el;
    };

    it('un clic en un hueco donde no cabe la hora entera elige un paso', async () => {
        montar({ view: 'day', rules: { creatable: true, createOverlap: false }, events: [cita(1, 'AA', '14 09:00', '14 10:00'), cita(2, 'BB', '14 10:30', '14 12:00')] });
        const el = columna();
        for (const [y, end] of [[1010, '10:30'], [1310, '14:00']] as const) {
            apunta('pointerdown', el, y);
            apunta('pointerup', window as any, y);
            expect(props.onSelect.mock.lastCall![0].end).toBe(`2026-10-14 ${end}`);
        }
        // Y donde no cabe ni eso, lo dice.
        apunta('pointerdown', el, 1110);
        apunta('pointerup', window as any, 1110);
        expect(props.onSelect).toHaveBeenCalledTimes(2);
    });

    it('un control dentro del slot `event` es suyo', async () => {
        montar({ view: 'day' });
        columna();
        const campo = evento('BB').appendChild(document.createElement('input'));
        apunta('pointerdown', campo, 1100);
        apunta('pointermove', window as any, 1300);
        await nextTick();
        expect(previa()).toBeNull();
        apunta('pointerdown', evento('BB'), 1100);
        apunta('pointermove', window as any, 1300);
        await nextTick();
        expect(previa()).not.toBeNull();
        apunta('pointerup', window as any, 1300);
        await vi.waitFor(() => expect(de(2).start).toBe('2026-10-14 13:00'));
    });
});

describe('carriles', () => {
    const at = (t: string) => parseMarker(`2026-10-14 ${t}`)!;
    const lane: Lane = { kind: 'time', start: at('00:00'), end: at('00:00') + 86400, step: 1800, resource: null };
    const en = (t: string): Hit => ({ lane, at: at(t) });
    const reglas = (own = {}) => resolveRules({ editable: true, ...own }, { slotMinutes: 30, slotMin: 0, timedSeconds: 3600, allDayDays: 1 });
    const estira = (inicio: string, fin: string, de: string, a: string, alPrincipio = false) => {
        const [item] = readEvents([{ id: 1, title: 'x', start: `2026-10-14 ${inicio}`, end: `2026-10-14 ${fin}` }]);
        return formatMarker(stretchTo(item!, en(de), en(a), alPrincipio, reglas())).slice(11, 16);
    };

    it('un borde se corre lo que se corre el puntero, y pasa por todas las líneas', () => {
        // Se dibuja más alto de lo que dura: el asa cae en el paso siguiente.
        expect(estira('09:00', '09:05', '09:30', '09:30')).toBe('09:05');
        expect(estira('09:00', '09:15', '09:00', '09:30')).toBe('09:30');
        expect(estira('11:00', '11:50', '11:30', '12:00')).toBe('12:00');
        expect(estira('11:00', '11:50', '11:30', '11:00')).toBe('11:30');
        expect(estira('09:10', '12:00', '09:00', '08:30', true)).toBe('09:00');
        // Nunca por debajo de un paso, ni más corto de lo que ya era.
        expect(estira('09:00', '09:15', '09:00', '07:00')).toBe('09:15');
        expect(estira('09:00', '11:00', '10:30', '07:00')).toBe('09:30');
    });

    it('los pasos se cuentan desde donde diga el servidor', () => {
        const base = { slotMinutes: 30, slotMin: 8.25 * 3600, timedSeconds: 3600, allDayDays: 1 };
        expect(resolveRules({}, base).slotMin).toBe(8.25 * 3600);
        expect(resolveRules({ snapOffsetMinutes: 0 }, base).slotMin).toBe(0);
        expect(resolveRules({ snapOffsetMinutes: 495 }, base).slotMin).toBe(8.25 * 3600);
    });

    it('en un borde solo se desplaza hacia donde se ha ido', () => {
        const caja = document.body.appendChild(document.createElement('div'));
        caja.style.overflowY = 'auto';
        caja.getBoundingClientRect = () => ({ left: 0, right: 500, top: 0, bottom: 500, width: 500, height: 500 }) as DOMRect;
        caja.scrollBy = ((o: ScrollToOptions) => (caja.scrollTop += o.top ?? 0)) as any;
        caja.scrollTop = 100;
        expect(scrollAtEdge(caja, 250, 10, (_, way) => way > 0)).toBe(false);
        expect(scrollAtEdge(caja, 250, 10, () => true)).toBe(true);
        expect(caja.scrollTop).toBeLessThan(100);
    });
});

describe('un evento sin recurso, con el teclado', () => {
    it.each([['resource-week', true], ['resource-day', true], ['resource-week', false], ['resource-day', false]])('%s, cambiar de sala: %s', async (view, resourceEditable) => {
        montar({ events: [cita(1, 'Suelto', '14 09:00', '14 11:00')], resources: recursos, view, rules: { editable: true, resourceEditable } });
        await agarrar('Suelto', 'ArrowRight', 'Enter');
        await asentar();
        expect(de(1).start).toBe('2026-10-15 09:00');
        expect(de(1).resourceIds ?? []).toEqual([]);
    });
});

