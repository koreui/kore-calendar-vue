/** Lo que encontró la revisión del calendario. */
import { createKoreUi } from '@kore-ui/vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import { KoreCalendar } from '../src';
import { isKnownColor } from '../src/color';
import { createFormatter } from '../src/format';
import { layoutTimeline } from '../src/layout/timeline';
import { markerOf } from '../src/time/marker';

let wrapper: VueWrapper | undefined;
const plugins = [createKoreUi()] as never;
const montar = (props: Record<string, unknown> = {}, slots = {}) =>
    (wrapper = mount(KoreCalendar as never, { props: { date: '2026-10-14', now: '2026-10-14 10:30', ...props } as never, slots, attachTo: document.body, global: { plugins } }));
/** Dentro de quien lo usa, para poder cambiar lo que se le pasa. */
const dentroDe = (render: () => unknown) => (wrapper = mount(defineComponent({ setup: () => render as never }), { attachTo: document.body, global: { plugins } }));
const cita = { id: 1, title: 'Cita', start: '2026-10-14 09:00' };

afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('la cabecera y las columnas comparten caja', async () => {
    montar({ view: 'resource-day', resources: [{ id: 1, title: 'Sala de juntas grande de la planta baja' }, { id: 2, title: 'B' }] });
    for (const view of ['resource-day', 'timeline-day']) {
        await wrapper!.setProps({ view } as never);
        const cabecera = wrapper!.find('[data-kore-head]').element;
        expect(cabecera.parentElement!.children).toHaveLength(2);
        expect(cabecera.parentElement!.getAttribute('role')).toBeNull();
        expect(wrapper!.html()).not.toContain('w-max');
    }
});

it('una ranura del cronograma mide lo que su rótulo', async () => {
    montar({ view: 'timeline-day', resources: [{ id: 1, title: 'A' }], locale: 'es' });
    const ancho = () => (wrapper!.find('[data-kore-head]').element.parentElement as HTMLElement).getAttribute('style');
    const corto = ancho();
    await wrapper!.setProps({ locale: 'es-MX' } as never);
    expect(ancho()).not.toBe(corto);
});

it.each([undefined, null, 1791795600, {}])('un inicio que no es texto (%s) se salta', (start) => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    montar({ events: [cita, { id: 2, title: 'Malo', start }, { ...cita, id: 3, end: 123 }] });
    expect(wrapper!.findAll('[data-kore-event]')).toHaveLength(1);
    expect(aviso).toHaveBeenCalledTimes(2);
});

describe('lo que cambia quien lo usa', () => {
    it('el slot `event`', async () => {
        const n = ref(1);
        const isPropio = ref(true);
        dentroDe(() => h(KoreCalendar as never, { date: '2026-10-14', events: [cita] }, isPropio.value ? { event: ((texto) => () => texto)(`n${n.value}`) } : {}));
        const texto = () => wrapper!.find('[data-kore-event]').text();
        expect(texto()).toBe('n1');
        n.value = 2;
        await nextTick();
        expect(texto()).toBe('n2');
        isPropio.value = false;
        await nextTick();
        expect(texto()).toContain('Cita');
    });

    it('si alguien escucha `event-click`', async () => {
        const isEditando = ref(false);
        dentroDe(() => h(KoreCalendar as never, { date: '2026-10-14', events: [cita], ...(isEditando.value ? { onEventClick: () => {} } : {}) }));
        const rol = () => wrapper!.find('[data-kore-event]').attributes('role');
        expect(rol()).toBeUndefined();
        isEditando.value = true;
        await nextTick();
        expect(rol()).toBe('button');
        isEditando.value = false;
        await nextTick();
        expect(rol()).toBeUndefined();
    });
});

it('al llegar más recursos con el cronograma desplazado, pinta los que se ven', async () => {
    vi.stubGlobal('ResizeObserver', undefined);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    const recursos = (total: number) => Array.from({ length: total }, (_, id) => ({ id, title: `R${id}` }));
    montar({ view: 'timeline-day', resources: recursos(90) });
    wrapper!.find('[role=table]').element.scrollTop = 3000;
    await wrapper!.setProps({ resources: recursos(400) } as never);
    await nextTick();
    const filas = wrapper!.findAll('.kore-calendar-timeline-row').map((fila) => fila.text());
    // 3.000 px entre 40 px de fila: la 75.
    expect(filas.some((fila) => fila.includes('R75'))).toBe(true);
    expect(filas.some((fila) => fila.includes('R200'))).toBe(false);
});

it('pasadas las 24:00 pide también el día de esa madrugada', async () => {
    montar({ view: 'week', slotMaxTime: '26:00' });
    const ultimo = () => wrapper!.emitted('range-change')!.at(-1)![0];
    expect(ultimo()).toMatchObject({ start: '2026-10-12', end: '2026-10-20' });
    await wrapper!.setProps({ slotMaxTime: '24:00' } as never);
    expect(ultimo()).toMatchObject({ start: '2026-10-12', end: '2026-10-19' });
    await wrapper!.setProps({ view: 'month', slotMaxTime: '26:00' } as never);
    expect(ultimo()).toMatchObject({ end: '2026-11-09' });
});

it('en el móvil, si no se acepta su vista, dice igual qué se ve', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    montar({ view: 'month', mobileView: 'list', 'onUpdate:view': () => {} });
    await nextTick();
    await nextTick();
    expect(wrapper!.emitted('range-change')).toHaveLength(1);
    wrapper!.unmount();
    montar({ mobileView: 'list' });
    await nextTick();
    await nextTick();
    expect(wrapper!.emitted('range-change')!.map(([rango]) => (rango as { view: string }).view)).toEqual(['list']);
});

it('un color que el navegador no entiende deja el de fábrica, y avisa', async () => {
    vi.stubGlobal('CSS', { supports: (_: string, valor: string) => valor !== 'rojo' });
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect([isKnownColor('rojo'), isKnownColor('red'), isKnownColor('chart-3')]).toEqual([false, true, true]);
    montar({ events: [{ ...cita, color: 'rojo' }, { ...cita, id: 2, color: 'red' }] });
    await nextTick();
    expect(wrapper!.findAll('[data-kore-event]').map((e) => e.attributes('style') || null)).toEqual([null, '--kore-event: red;']);
    expect(aviso).toHaveBeenCalledTimes(1);
});

describe('la rejilla', () => {
    const horas = () => wrapper!.findAll('[data-kore-gutter] span').map((s) => s.text());
    it('rotula la primera ranura de cada hora', async () => {
        montar({ view: 'day', slotMinTime: '08:15', slotMaxTime: '11:15' });
        expect(horas()).toEqual(['8:15', '9:15', '10:15']);
        await wrapper!.setProps({ slotMinTime: '08:00', slotMaxTime: '10:00' } as never);
        expect(horas()).toEqual(['8:00', '9:00']);
    });

    it.each([0, -30, Number.NaN])('con ranuras de %s minutos usa las de fábrica', (slotMinutes) => {
        montar({ view: 'day', slotMinutes, slotMinTime: '08:00', slotMaxTime: '10:00' });
        expect(wrapper!.findAll('[data-kore-gutter] > div')).toHaveLength(4);
    });

    it('el cronograma tampoco se cuelga', () => {
        const day = markerOf(2026, 10, 14);
        const range = { unit: 'day', render: { start: day, end: day + 86_400 } } as never;
        expect(layoutTimeline(range, [], day, { compare: () => 0, slotSeconds: 0 }).slots).toHaveLength(24);
    });
});

it('las horas se escriben igual en Node y en cada navegador', () => {
    const at = markerOf(2026, 10, 14, 9);
    expect(createFormatter('es-AR').time(at)).toBe('9:00 a. m.');
    // Lo que da Firefox en alemán.
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function () {
        return { format: () => '09:00' } as never;
    });
    expect(createFormatter('de').time(at)).toBe('9:00');
    // Si alguien pide las dos cifras, se respetan.
    expect(createFormatter('de', { time: { hour: '2-digit', minute: '2-digit' } }).time(at)).toBe('09:00');
});

it('con `KeepAlive` vuelve a donde estaba', async () => {
    const isVisible = ref(true);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    dentroDe(() => h(KeepAlive, null, { default: () => (isVisible.value ? h(KoreCalendar as never, { view: 'week', date: '2026-10-14' }) : null) }));
    const tabla = wrapper!.find('[role=table]').element;
    tabla.scrollTop = 700;
    tabla.dispatchEvent(new Event('scroll'));
    isVisible.value = false;
    await nextTick();
    tabla.scrollTop = 0;
    isVisible.value = true;
    await nextTick();
    expect(tabla.scrollTop).toBe(700);
});

it('dice cuántos solapes hay aunque el servidor no mande todos', () => {
    const varios = ['b', 'c', 'd'].map((key) => ({ id: key, key, title: key.toUpperCase(), start: '2026-10-14 09:00' }));
    montar({ view: 'day', highlightConflicts: true, events: [{ ...cita, conflictsWith: ['b', 'c', 'd'], conflictCount: 299 }, ...varios] });
    expect(wrapper!.find('.kore-calendar-conflict .sr-only').text()).toBe('En conflicto con «B», «C», «D» y 296 más');
});
