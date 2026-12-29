/** Lo que salió en el segundo repaso. */
import { createKoreUi, KoreToaster } from '@kore-ui/vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive } from 'vue';
import { KoreCalendar } from '../src';
import { createFormatter } from '../src/format';
import { parseMarker } from '../src/time/marker';
import { isSkipped } from '../src/time/zone';

const recursos = [{ id: 'a', title: 'Sala A' }, { id: 'b', title: 'Sala B' }];
let wrapper: VueWrapper | undefined;
let props: Record<string, any>;
function montar(own: Record<string, unknown>) {
    props = reactive({ date: '2026-10-14', now: '2026-10-14 10:30', 'onUpdate:events': (e: unknown) => (props.events = e), onChange: vi.fn(), ...own });
    wrapper = mount(defineComponent({ render: () => [h(KoreCalendar as any, props), h(KoreToaster)] }), { attachTo: document.body, global: { plugins: [createKoreUi()] } });
}
const evento = (titulo: string) => [...document.querySelectorAll<HTMLElement>('[data-kore-event]')].find((el) => el.textContent!.includes(titulo))!;
const filas = () => wrapper!.findAll('.kore-calendar-timeline-row [role=rowheader]').map((el) => el.text());
const boton = (nombre: string) => [...document.querySelectorAll('button')].find((el) => el.textContent!.trim() === nombre || el.getAttribute('aria-label') === nombre)!;
const tecla = async (el: Element, ...teclas: string[]) => {
    for (const key of teclas) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await nextTick();
        await nextTick();
    }
};
const avisos = () => document.querySelector('[data-kore-toaster], [role=region]')?.textContent ?? document.body.textContent!;

afterEach(() => {
    wrapper?.unmount();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
});

describe('los que no tienen recurso', () => {
    const eventos = [
        { id: 1, title: 'Con sala', start: '2026-10-14 09:00', end: '2026-10-14 11:00', resourceIds: ['a'] },
        { id: 2, title: 'Suelto', start: '2026-10-14 09:00', end: '2026-10-14 11:00' },
        { id: 3, title: 'Perdido', start: '2026-10-14 12:00', end: '2026-10-14 13:00', resourceIds: ['zzz'] },
    ];

    it('salen en su fila del cronograma, solo si los hay', async () => {
        montar({ events: eventos, resources: recursos, view: 'timeline-day' });
        expect(filas()).toEqual(['Sala A', 'Sala B', 'Sin recurso']);
        const ultima = wrapper!.findAll('.kore-calendar-timeline-row')[2]!;
        expect(ultima.text()).toContain('Suelto');
        expect(ultima.text()).toContain('Perdido');
        expect(ultima.text()).not.toContain('Con sala');
        props.events = eventos.slice(0, 1);
        await nextTick();
        expect(filas()).toEqual(['Sala A', 'Sala B']);
        props.events = eventos;
        props.date = '2026-10-15';
        await nextTick();
        expect(filas()).toEqual(['Sala A', 'Sala B']);
    });

    it('salen en su columna, y el teclado los lleva desde ella a la última sala del mismo día', async () => {
        montar({ events: eventos, resources: recursos, view: 'resource-day', rules: { editable: true } });
        expect(wrapper!.findAll('[role=columnheader]').map((el) => el.text()).join()).toContain('Sin recurso');
        expect(document.querySelectorAll('[data-kore-event="2:' + parseMarker('2026-10-14 09:00') + '"]')).toHaveLength(1);
        const el = evento('Suelto');
        el.focus();
        await tecla(el, ' ', 'ArrowLeft', 'Enter');
        await vi.waitFor(() => expect(props.events.find((e: any) => e.id === 2)).toMatchObject({ resourceIds: ['b'], start: expect.stringContaining('2026-10-14') }));
    });

    it('un fondo de una sala no tiñe la suya', () => {
        montar({ events: [...eventos, { id: 9, title: 'Limpieza', start: '2026-10-14 15:00', end: '2026-10-14 16:00', resourceIds: ['a'], display: 'background' }], resources: recursos, view: 'timeline-day' });
        expect(document.body.textContent!.split('Limpieza')).toHaveLength(2);
    });

    it('el teclado los lleva a una sala', async () => {
        montar({ events: eventos, resources: recursos, view: 'timeline-day', rules: { editable: true } });
        const el = evento('Suelto');
        el.focus();
        await tecla(el, ' ', 'ArrowUp', 'Enter');
        await vi.waitFor(() => expect(props.events.find((e: any) => e.id === 2).resourceIds).toEqual(['b']));
    });
});

describe('sin título', () => {
    const eventos = [{ id: 1, title: null, start: '2026-10-14 09:00', end: '2026-10-14 11:00' }];

    it('lo dice en todas partes y se le puede poner', async () => {
        montar({ events: eventos, view: 'week', rules: { editable: true }, form: true });
        expect(evento('(Sin título)')).toBeTruthy();
        evento('(Sin título)').click();
        await vi.waitFor(() => expect(document.querySelector('input[name=title]')).toBeTruthy());
        const campo = document.querySelector<HTMLInputElement>('input[name=title]')!;
        expect(campo.value).toBe('');
        campo.value = 'Ya tiene';
        campo.dispatchEvent(new Event('input', { bubbles: true }));
        await nextTick();
        boton('Guardar').click();
        await vi.waitFor(() => expect(props.events[0].title).toBe('Ya tiene'));
    });

    it.each(['month', 'list', 'timeline-day'])('en %s', (view) => {
        montar({ events: eventos, view, resources: recursos });
        expect(document.body.textContent).toContain('(Sin título)');
        expect(document.body.textContent).not.toContain('null');
    });
});

it('avisa a la vista al mover una fecha de una serie y al deshacer', async () => {
    const serie = [12, 13].map((d) => ({ id: 1, key: `1:${d}`, title: 'Daily', start: `2026-10-${d} 09:00`, end: `2026-10-${d} 10:00`, recurring: true }));
    montar({ events: [...serie, { id: 2, title: 'Suelto', start: '2026-10-14 09:00', end: '2026-10-14 10:00' }], view: 'week', rules: { editable: true }, undoable: true });
    evento('Daily').focus();
    await tecla(evento('Daily'), ' ', 'ArrowDown', 'Enter');
    await vi.waitFor(() => expect(boton('Solo este evento')).toBeTruthy());
    boton('Solo este evento').click();
    await vi.waitFor(() => expect(avisos()).toContain('«Daily» movido al lunes, 12 de octubre'));
    evento('Suelto').focus();
    await tecla(evento('Suelto'), ' ', 'ArrowDown', 'Enter');
    await vi.waitFor(() => expect(boton('Deshacer')).toBeTruthy());
    boton('Deshacer').click();
    await vi.waitFor(() => expect(avisos()).toContain('Cambio deshecho'));
});

it('el marco de foco no sale con Mayús tras pulsar con el ratón', async () => {
    montar({ events: [], view: 'week' });
    const raiz = document.querySelector<HTMLElement>('.kore-calendar')!;
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(raiz.dataset.korePointer).toBe('');
    await tecla(document.body, 'Shift');
    expect(raiz.dataset.korePointer).toBe('');
    await tecla(document.body, 'Tab');
    expect(raiz.dataset.korePointer).toBeUndefined();
});

it('la hora de uno de varios días dice qué días', () => {
    const f = createFormatter('es');
    const entre = (a: string, b: string) => f.span(parseMarker(a)!, parseMarker(b)!);
    expect(entre('2026-10-13 15:00', '2026-10-16 11:00')).toBe('mar 15:00 – vie 11:00');
    expect(entre('2026-10-13 22:00', '2026-10-14 02:00')).toBe('22:00 – 2:00');
    expect(entre('2026-10-13 15:00', '2026-10-21 11:00')).toBe('mar 13 15:00 – mié 21 11:00');
});

it('sabe qué horas se salta un cambio de hora', () => {
    const salta = (at: string, zona?: string) => isSkipped(parseMarker(at)!, zona);
    expect(salta('2027-03-28 02:00', 'Europe/Madrid')).toBe(true);
    expect(salta('2027-03-28 02:59', 'Europe/Madrid')).toBe(true);
    expect(salta('2027-03-28 03:00', 'Europe/Madrid')).toBe(false);
    expect(salta('2027-03-28 01:59', 'Europe/Madrid')).toBe(false);
    // La que se repite sí existe.
    expect(salta('2026-10-25 02:30', 'Europe/Madrid')).toBe(false);
    expect(salta('2026-10-04 02:15', 'Australia/Lord_Howe')).toBe(true);
    expect(salta('2027-03-28 02:00')).toBe(false);
    expect(salta('2027-03-28 02:00', 'No/Existe')).toBe(false);
});

it('el formulario no guarda en una hora que no existe', async () => {
    montar({ events: [], view: 'week', date: '2027-03-28', now: '2027-03-27 10:00', timezone: 'Europe/Madrid', rules: { creatable: true }, form: true });
    (wrapper!.findComponent(KoreCalendar as any).vm as any).create({ start: '2027-03-28 02:00', end: '2027-03-28 04:00' });
    await vi.waitFor(() => expect(document.querySelector('input[name=title]')).toBeTruthy());
    const campo = document.querySelector<HTMLInputElement>('input[name=title]')!;
    campo.value = 'Guardia';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    boton('Guardar').click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Esa hora no existe ese día'));
    expect(props.events).toEqual([]);
});

it('de fábrica enseña los simultáneos que se pueden leer', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(568);
    const eventos = Array.from({ length: 6 }, (_, i) => ({ id: i, title: `E${i}`, start: '2026-10-14 09:00', end: '2026-10-14 10:00' }));
    montar({ events: eventos, view: 'week' });
    await nextTick();
    // (568 - 64) / 7 días = 72 px: dos.
    expect(document.querySelectorAll('.kore-calendar-timed [data-kore-event]')).toHaveLength(2);
    expect(document.body.textContent).toContain('+4 más');
    props.maxStack = null;
    await nextTick();
    expect(document.querySelectorAll('.kore-calendar-timed [data-kore-event]')).toHaveLength(6);
    vi.restoreAllMocks();
});

it('soltarlo fuera del calendario lo deja donde estaba', async () => {
    montar({ events: [{ id: 1, title: 'Taller', start: '2026-10-14 11:00', end: '2026-10-14 13:00' }], view: 'week', rules: { editable: true } });
    const rejilla = document.querySelector<HTMLElement>('.kore-calendar-scroll')!;
    rejilla.getBoundingClientRect = () => new DOMRect(0, 100, 700, 500);
    const carriles = [...document.querySelectorAll<HTMLElement>('[data-kore-lane^="time"]')];
    for (const [i, el] of carriles.entries()) el.getBoundingClientRect = () => new DOMRect(i * 100, 100, 100, 480);
    document.elementsFromPoint = (x, y) => (y < 100 || y > 600 ? [] : [carriles[Math.floor(x / 100)]!]);
    const raton = (tipo: string, el: EventTarget, x: number, y: number) => el.dispatchEvent(Object.assign(new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1, pointerType: 'mouse' }));
    raton('pointerdown', evento('Taller'), 250, 330);
    raton('pointermove', window, 350, 330);
    await nextTick();
    expect(document.querySelector('[data-kore-preview]')).toBeTruthy();
    raton('pointermove', window, 350, 20);
    await nextTick();
    expect(document.querySelector('[data-kore-preview]')).toBeNull();
    raton('pointerup', window, 350, 20);
    await nextTick();
    expect(props.onChange).not.toHaveBeenCalled();
    raton('pointerdown', evento('Taller'), 250, 330);
    raton('pointermove', window, 350, 330);
    raton('pointerup', window, 350, 330);
    await vi.waitFor(() => expect(props.onChange).toHaveBeenCalledOnce());
});

describe('tercer repaso', () => {
    it('un título que no es texto se escribe, y no tumba la página', async () => {
        montar({ events: [{ id: 1, title: 101, start: '2026-10-14 09:00', end: '2026-10-14 11:00' }], view: 'week', rules: { editable: true }, form: true });
        expect(evento('101')).toBeTruthy();
        evento('101').click();
        await vi.waitFor(() => expect(document.querySelector<HTMLInputElement>('input[name=title]')?.value).toBe('101'));
    });

    it('quitar la fecha de fin quita también la hora', async () => {
        montar({ events: [{ id: 1, title: 'Uno', start: '2026-10-14 09:00', end: '2026-10-14 11:00' }], view: 'week', rules: { editable: true }, form: true });
        evento('Uno').click();
        await vi.waitFor(() => expect(document.querySelector('input[name=end_time]')).toBeTruthy());
        const valor = (name: string) => document.querySelector<HTMLInputElement>(`input[name=${name}]`)?.value ?? '';
        expect(valor('end_time')).toContain('11:00');
        const campo = document.querySelector('input[name=end]')!.closest('.kore-field') ?? document.querySelector('input[name=end]')!.parentElement!;
        (campo.querySelector('button[aria-label="Limpiar"]') as HTMLElement).click();
        await nextTick();
        await nextTick();
        expect([valor('end'), valor('end_time')]).toEqual(['', '']);
    });

    it('un título larguísimo dice cuánto cabe', async () => {
        montar({ events: [], view: 'week', rules: { editable: true, creatable: true }, form: true });
        boton('Nuevo evento').click();
        await vi.waitFor(() => expect(document.querySelector('input[name=title]')).toBeTruthy());
        const campo = document.querySelector<HTMLInputElement>('input[name=title]')!;
        campo.value = 'a'.repeat(300);
        campo.dispatchEvent(new Event('input', { bubbles: true }));
        campo.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await vi.waitFor(() => expect(document.body.textContent).toContain('255'));
    });
});
