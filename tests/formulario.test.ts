import { createKoreUi, KoreSelect, KoreToaster } from '@kore-ui/vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive } from 'vue';
import { KoreCalendar } from '../src';
import { dropMidnight, fieldsOf, giveTimes, readSpan, shiftStart } from '../src/interaction/form';
import { parseMarker } from '../src/time/marker';

const eventos = [
    { id: 1, title: 'Daily', start: '2026-10-12 09:07:30', end: '2026-10-12 09:30:00', color: '#ff0000', meta: { sala: 'A' } },
    { id: 2, title: 'Feria', start: '2026-10-13', end: '2026-10-16' },
    { id: 3, title: 'Taller', start: '2026-10-14 11:00', resourceIds: ['a', 'b'] },
    { id: 4, title: 'Fijo', start: '2026-10-15 09:00', end: '2026-10-15 10:00', canEdit: false },
    { id: 's', key: 's:1', title: 'Clase', start: '2026-10-14 16:00', end: '2026-10-14 17:00', recurring: true },
    { id: 's', key: 's:2', title: 'Clase', start: '2026-10-15 16:00', end: '2026-10-15 17:00', recurring: true },
    { id: 's', key: 's:3', title: 'Clase', start: '2026-10-16 16:00', end: '2026-10-16 17:00', recurring: true },
];
const recursos = [{ id: 'a', title: 'Sala A' }, { id: 'b', title: 'Sala B' }];

let wrapper: VueWrapper | undefined;
let props: Record<string, any>;
let calendario: any;
function montar(own: Record<string, unknown> = {}, slots: Record<string, any> = {}) {
    props = reactive({ events: eventos, date: '2026-10-14', now: '2026-10-14 10:40', view: 'week', form: true, rules: { editable: true, creatable: true }, 'onUpdate:events': (e: unknown) => (props.events = e), onChange: vi.fn(), onSelect: vi.fn(), onActionError: vi.fn(), ...own });
    const Padre = defineComponent({ render: () => [h(KoreCalendar as any, { ...props, ref: (el: any) => (calendario = el) }, slots), h(KoreToaster)] });
    wrapper = mount(Padre, { attachTo: document.body, global: { plugins: [createKoreUi()] } });
}
const evento = (titulo: string) => [...document.querySelectorAll<HTMLElement>('[data-kore-event]')].find((el) => el.textContent!.includes(titulo))!;
const dialogo = (titulo: string) => [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].find((el) => el.textContent!.includes(titulo) && el.style.display !== 'none');
const boton = (texto: string, en: ParentNode = document) => [...en.querySelectorAll<HTMLButtonElement>('button')].filter((el) => (el.textContent!.trim() || el.ariaLabel) === texto).at(-1)!;
const asentar = async () => { await flushPromises(); await vi.waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull()); };
const abrir = async (titulo: string) => { evento(titulo).click(); await flushPromises(); };
const campo = (nombre: string) => document.querySelector<HTMLInputElement>(`form input[name="${nombre}"]`)!;
const escribir = async (texto: string) => { const el = campo('title'); el.value = texto; el.dispatchEvent(new Event('input', { bubbles: true })); await nextTick(); };
const guardar = async () => { document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true })); await flushPromises(); };

afterEach(() => { wrapper?.unmount(); document.body.innerHTML = ''; });

describe('las fechas del formulario', () => {
    const abierto = { start: parseMarker('2026-10-13')!, end: parseMarker('2026-10-16')!, allDay: true, resourceId: null };

    it('el final de un día completo se escribe inclusivo', () => {
        const campos = fieldsOf(abierto);
        expect(campos).toMatchObject({ startDate: '2026-10-13', endDate: '2026-10-15', startTime: null, endTime: null });
        campos.endDate = '2026-10-14';
        expect(readSpan(campos, abierto).end).toBe(parseMarker('2026-10-15'));
    });

    it('el final sigue al inicio, y lo que no se toca conserva sus segundos', () => {
        const conHora = { start: parseMarker('2026-10-12 23:30:15')!, end: parseMarker('2026-10-13 00:15:20')!, allDay: false, resourceId: null };
        const campos = fieldsOf(conHora);
        expect(readSpan(campos, conHora)).toEqual({ start: conHora.start, end: conHora.end });
        shiftStart(campos, { startDate: '2026-10-12', startTime: '09:00' });
        expect(campos).toMatchObject({ endDate: '2026-10-12', endTime: '09:45' });
        // Vaciarlo no arrastra el final.
        shiftStart(campos, { startDate: null, startTime: '09:00' });
        expect(campos).toMatchObject({ endDate: '2026-10-12', endTime: '09:45' });
    });

    it('al dejar de ser de día completo toma una hora', () => {
        const campos = { ...fieldsOf({ ...abierto, end: parseMarker('2026-10-14')! }), allDay: false };
        giveTimes(campos, '08:00', 3600);
        expect(campos).toMatchObject({ startTime: '08:00', endDate: '2026-10-13', endTime: '09:00' });
    });
});

describe('editar', () => {
    it('guarda lo escrito y conserva lo que no se toca', async () => {
        montar();
        await abrir('Daily');
        expect(dialogo('Editar evento')).toBeTruthy();
        expect(campo('title').value).toBe('Daily');
        // Su color no es de la lista y se ofrece.
        expect(document.querySelector<HTMLInputElement>('form input[type=radio]:checked')!.value).toBe('#ff0000');
        await escribir('  Diaria ');
        await guardar();
        expect(props.events[0]).toMatchObject({ id: 1, title: 'Diaria', start: '2026-10-12 09:07:30', end: '2026-10-12 09:30:00', color: '#ff0000', meta: { sala: 'A' } });
        expect(props.onChange.mock.calls[0][0]).toMatchObject({ type: 'edit', title: 'Diaria', request: { action: 'edit', key: '1:1791796050', title: 'Diaria', start: '2026-10-12 09:07:30', end: '2026-10-12 09:30', resourceId: null, color: '#ff0000' } });
        await vi.waitFor(() => expect(document.querySelector('form')).toBeNull());
        await vi.waitFor(() => expect(document.body.textContent).toContain('«Diaria» guardado'));
    });

    it('uno sin final sigue sin él, y uno en dos salas sigue en las dos', async () => {
        montar({ resources: recursos });
        await abrir('Taller');
        expect(campo('end').value).toBe('');
        await escribir('Taller 2');
        await guardar();
        const { title, end, resourceIds } = props.events[2];
        expect({ title, end, resourceIds }).toEqual({ title: 'Taller 2', end: undefined, resourceIds: ['a', 'b'] });
        expect(props.onChange.mock.calls[0][0].request.end).toBeNull();
    });

    it('Intro lo abre, y no con otra tecla a la vez ni si se mantiene', async () => {
        montar();
        const pulsar = async (mas: KeyboardEventInit) => { evento('Daily').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...mas })); await flushPromises(); };
        await pulsar({ ctrlKey: true });
        await pulsar({ repeat: true });
        expect(dialogo('Editar evento')).toBeUndefined();
        await pulsar({});
        expect(dialogo('Editar evento')).toBeTruthy();
    });

    it('sin cambios se cierra sin avisar a nadie', async () => {
        const action = vi.fn();
        montar({ action });
        await abrir('Daily');
        await guardar();
        await vi.waitFor(() => expect(document.querySelector('form')).toBeNull());
        expect(action).not.toHaveBeenCalled();
    });

    it('dice qué falta y lleva el foco allí', async () => {
        montar();
        await abrir('Daily');
        await escribir('  ');
        await guardar();
        expect(document.querySelector('form')!.textContent).toContain('Este campo es obligatorio');
        await vi.waitFor(() => expect(document.activeElement).toBe(campo('title')));
        expect(props.onChange).not.toHaveBeenCalled();
    });

    it('si el servidor lo rechaza sigue abierto, con el motivo y lo escrito', async () => {
        let error: Error = new Error('{"code":"outside_hours","resource":null}');
        montar({ action: () => Promise.reject(error) });
        await abrir('Daily');
        await escribir('Otra');
        await guardar();
        expect(document.querySelector('form')!.textContent).toContain('Fuera del horario laboral');
        expect(campo('title').value).toBe('Otra');
        expect(props.events).toEqual(eventos);
        // Un error de validación va a su campo, y no se repite arriba.
        error = Object.assign(new Error('Ya hay uno igual.'), { errors: { title: 'Ya hay uno igual.' } });
        await guardar();
        expect(document.querySelector('form')!.textContent!.split('Ya hay uno igual.')).toHaveLength(2);
        expect(campo('title').getAttribute('aria-invalid')).toBe('true');
        expect(props.onActionError).toHaveBeenCalledTimes(2);
    });

    it('no se abre en uno que no se puede editar, ni si se evita', async () => {
        montar({ onEventClick: (_: unknown, native: Event) => native.preventDefault() });
        await abrir('Daily');
        expect(document.querySelector('form')).toBeNull();
        wrapper!.unmount();
        montar();
        await abrir('Fijo');
        expect(document.querySelector('form')).toBeNull();
        expect(evento('Fijo').getAttribute('role')).toBe('button');
        calendario.edit(4);
        await flushPromises();
        expect(document.querySelector('form')).toBeNull();
    });
});

describe('crear', () => {
    it('con el botón, a la próxima hora', async () => {
        montar();
        boton('Nuevo evento').click();
        await flushPromises();
        expect([campo('start').value, campo('start_time').value, campo('end_time').value]).toEqual(['2026-10-14', '11:00', '12:00']);
        await escribir('Nueva');
        await guardar();
        expect(props.events).toHaveLength(8);
        expect(props.events[7]).toMatchObject({ title: 'Nueva', start: '2026-10-14 11:00', end: '2026-10-14 12:00', allDay: false });
        expect(props.events[7].id).toBeTruthy();
        expect(props.onChange.mock.calls[0][0]).toMatchObject({ type: 'create', event: { id: '' }, request: { action: 'create', title: 'Nueva' } });
    });

    it('con `action` solo se añade si lo devuelve', async () => {
        const action = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 99, color: 'info' });
        montar({ action });
        for (const total of [7, 8]) {
            calendario.create({ start: '2026-10-15' });
            await flushPromises();
            await escribir('Nueva');
            await guardar();
            await vi.waitFor(() => expect(document.querySelector('form')).toBeNull());
            expect(props.events).toHaveLength(total);
        }
        expect(props.events[7]).toMatchObject({ id: 99, color: 'info', start: '2026-10-15', end: '2026-10-16', allDay: true });
    });

    it('que se repita, y los campos del slot', async () => {
        const action = vi.fn();
        montar({ action, form: { repeat: true } }, { form: ({ meta, event }: any) => h('input', { id: 'sala', 'data-nuevo': event === null, value: meta.sala, onInput: (e: any) => (meta.sala = e.target.value) }) });
        calendario.create();
        await flushPromises();
        await escribir('Nueva');
        const sala = document.querySelector<HTMLInputElement>('#sala')!;
        expect(sala.dataset.nuevo).toBe('true');
        sala.value = 'B';
        sala.dispatchEvent(new Event('input'));
        wrapper!.findComponent(KoreSelect as any).vm.$emit('update:modelValue', 'week');
        await flushPromises();
        await guardar();
        expect(action.mock.calls[0]![0].request).toMatchObject({ repeat: { every: 'week', until: null }, meta: { sala: 'B' } });
    });

    it('no hay botón si no se puede', () => {
        montar({ rules: { editable: true } });
        expect(boton('Nuevo evento')).toBeUndefined();
    });
});

describe('eliminar', () => {
    it('pide confirmación', async () => {
        montar();
        await abrir('Daily');
        boton('Eliminar').click();
        await flushPromises();
        const pregunta = dialogo('¿Eliminar «Daily»?')!;
        expect(pregunta.getAttribute('role')).toBe('alertdialog');
        expect(props.events).toHaveLength(7);
        boton('Eliminar', pregunta).click();
        await asentar();
        expect(props.events.map((e: any) => e.id)).not.toContain(1);
        expect(props.onChange.mock.calls[0][0]).toMatchObject({ type: 'delete', title: 'Daily', request: { action: 'delete', key: '1:1791796050' } });
        await vi.waitFor(() => expect(document.querySelector('form')).toBeNull());
    });

    it('en una serie pregunta a qué alcanza; sin elegir, sigue abierto', async () => {
        montar();
        document.querySelector<HTMLElement>('[data-kore-event="s:2"]')!.click();
        await flushPromises();
        boton('Eliminar').click();
        await flushPromises();
        const pregunta = dialogo('Eliminar un evento recurrente')!;
        boton('Cancelar', pregunta).click();
        await flushPromises();
        expect(document.querySelector('form')).toBeTruthy();
        expect(props.events).toHaveLength(7);
        await vi.waitFor(() => { boton('Eliminar').click(); expect(dialogo('¿Qué eventos de la serie')).toBeTruthy(); });
        await flushPromises();
        boton('Este y los siguientes').click();
        await flushPromises();
        expect(props.events.filter((e: any) => e.id === 's').map((e: any) => e.key)).toEqual(['s:1']);
        expect(props.onChange.mock.calls[0][0].request).toEqual({ action: 'delete', key: 's:2', scope: 'following' });
    });
});

it('en la agenda también se abre', async () => {
    montar({ view: 'list' });
    await abrir('Daily');
    expect(document.querySelector('form')).toBeTruthy();
});

describe('lo que encontró la revisión', () => {
    it('sin servidor no pisa lo que ha cambiado mientras tanto, y si ya no está lo dice', async () => {
        montar();
        await abrir('Daily');
        props.events = props.events.map((e: any) => (e.id === 1 ? { ...e, color: 'info', start: '2026-10-12 08:00' } : e));
        await nextTick();
        await escribir('Diaria');
        await guardar();
        expect(props.events[0]).toMatchObject({ title: 'Diaria', color: 'info', start: '2026-10-12 08:00' });
        await vi.waitFor(() => expect(document.querySelector('form')).toBeNull());

        await abrir('Diaria');
        props.events = props.events.slice(1);
        await escribir('Otra');
        await guardar();
        expect(document.querySelector('form')!.textContent).toContain('ya no está disponible');
        expect(campo('title').value).toBe('Otra');
    });

    it('sin servidor, «Todos» cambia todas las fechas, y «Este y los siguientes» desde la suya', async () => {
        for (const [alcance, cuantas] of [['Todos los eventos', 3], ['Este y los siguientes', 2]] as const) {
            montar();
            calendario.edit('s:2');
            await flushPromises();
            await escribir('Yoga');
            await guardar();
            boton(alcance).click();
            await flushPromises();
            expect(props.events.filter((e: any) => e.title === 'Yoga').map((e: any) => e.start)).toHaveLength(cuantas);
            expect(props.events[4].start).toBe('2026-10-14 16:00');
            wrapper!.unmount();
            document.body.innerHTML = '';
        }
    });

    it('un error de un campo que no está se dice arriba, junto al de otro que sí', async () => {
        const errors = { title: 'Ya hay uno igual.', 'meta.telefono': 'Falta el teléfono.', start_time: 'Muy pronto.' };
        montar({ action: () => Promise.reject(Object.assign(new Error('Ya hay uno igual.'), { errors })) });
        await abrir('Feria');
        await escribir('Otra');
        await guardar();
        const aviso = [...document.querySelectorAll('form [role="alert"]')].map((el) => el.textContent!.trim());
        expect(aviso).toContain('Falta el teléfono. Muy pronto.');
        expect(document.querySelector('form')!.textContent!.split('Ya hay uno igual.')).toHaveLength(2);
    });

    it('si se corta a medias no dice que ha fallado', async () => {
        montar({ action: () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })) });
        await abrir('Daily');
        await escribir('Otra');
        await guardar();
        expect(document.querySelector('form')!.textContent).toContain('Comprueba si se ha guardado');
        expect(props.onActionError).not.toHaveBeenCalled();
    });

    it('«de lunes a viernes» no empieza en sábado', async () => {
        montar({ form: { repeat: true } });
        calendario.create({ start: '2026-10-17 09:00' });
        await flushPromises();
        await escribir('Clase');
        wrapper!.findAllComponents(KoreSelect as any).find((s: any) => s.props('name') === 'repeat')!.vm.$emit('update:modelValue', 'weekday');
        await nextTick();
        await guardar();
        expect(document.querySelector('form')!.textContent).toContain('Empieza en fin de semana');
        expect(props.onChange).not.toHaveBeenCalled();
    });

    it('hasta las 00:00, al pasar a día completo ocupa un día, y al volver recupera su hora', () => {
        const campos = fieldsOf({ start: parseMarker('2026-10-14 22:00')!, end: parseMarker('2026-10-15')!, allDay: false, resourceId: null });
        dropMidnight(campos);
        expect(campos.endDate).toBe('2026-10-14');
        giveTimes(campos, '08:00', 3600);
        expect(campos).toMatchObject({ startTime: '22:00', endDate: '2026-10-15', endTime: '00:00' });
    });

    it('las horas se escriben como en el calendario', async () => {
        montar({ locale: 'en-US' });
        await abrir('Clase');
        expect(document.querySelector('form')!.textContent).toMatch(/4:00\sPM|04:00\sPM/);
    });

    it('al eliminarlo, el foco va a su día', async () => {
        montar({ view: 'month' });
        evento('Daily').focus();
        await abrir('Daily');
        boton('Eliminar').click();
        await flushPromises();
        boton('Eliminar', dialogo('¿Eliminar')!).click();
        await flushPromises();
        await vi.waitFor(() => expect(document.activeElement!.textContent).toContain('12 de octubre'));
    });
});
