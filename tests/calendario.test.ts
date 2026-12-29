import { createKoreUi } from '@kore-ui/vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSSRApp, h, nextTick } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createKoreCalendar, KoreCalendar } from '../src';

const NOW = '2026-10-14 10:30';
const eventos = [
    { id: 1, title: 'Daily', start: '2026-10-12 09:00', end: '2026-10-12 09:15' },
    { id: 2, title: 'Feria', start: '2026-10-13', end: '2026-10-16', color: 'chart-3' },
    { id: 3, title: 'Taller', start: '2026-10-14 11:00', end: '2026-10-14 13:00', resourceIds: ['a'] },
];
const recursos = [{ id: 'a', title: 'Sala A', color: 'success' }, { id: 'b', title: 'Sala B' }];

let wrapper: VueWrapper | undefined;
const montar = (props: Record<string, unknown> = {}, slots = {}, plugins: unknown[] = []) =>
    (wrapper = mount(KoreCalendar as never, {
        props: { events: eventos, date: '2026-10-14', now: NOW, ...props } as never,
        slots,
        attachTo: document.body,
        global: { plugins: [createKoreUi(), ...plugins] as never },
    }));
const titulo = () => wrapper!.find('h2').text();
const boton = (nombre: string) => wrapper!.findAll('button').find((b) => b.text() === nombre || b.attributes('aria-label') === nombre)!;

afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    document.body.innerHTML = '';
});

describe('navegar', () => {
    it('cambia de fecha y de vista sin que nadie lo gobierne', async () => {
        montar();
        expect(titulo()).toBe('Octubre de 2026');
        await boton('Siguiente').trigger('click');
        expect(titulo()).toBe('Noviembre de 2026');
        await boton('Hoy').trigger('click');
        await boton('Semana').trigger('click');
        expect(titulo()).toBe('12 – 18 oct 2026');
        expect(boton('Semana').attributes('aria-pressed')).toBe('true');
        await boton('Día').trigger('click');
        expect(titulo()).toBe('Miércoles, 14 de octubre de 2026');
    });

    it('avisa de los días que hay que pedir, al montar y al cambiar', async () => {
        montar({ view: 'week' });
        expect(wrapper!.emitted('range-change')).toEqual([[{ view: 'week', date: '2026-10-14', start: '2026-10-12', end: '2026-10-19' }]]);
        await boton('Anterior').trigger('click');
        expect(wrapper!.emitted('range-change')![1]).toEqual([{ view: 'week', date: '2026-10-05', start: '2026-10-05', end: '2026-10-12' }]);
        expect(wrapper!.emitted('update:date')).toEqual([['2026-10-05']]);
        // Otra lista de eventos no es otro rango.
        await wrapper!.setProps({ events: [] } as never);
        expect(wrapper!.emitted('range-change')).toHaveLength(2);
    });

    it('si el padre no acepta el cambio, no cambia', async () => {
        montar({ view: 'month', 'onUpdate:view': () => {}, 'onUpdate:date': () => {} });
        await boton('Semana').trigger('click');
        await boton('Siguiente').trigger('click');
        expect(titulo()).toBe('Octubre de 2026');
        const select = wrapper!.find('select').element;
        select.value = 'day';
        select.dispatchEvent(new Event('change'));
        expect(select.value).toBe('month');
    });

    it('las vistas por recurso solo salen si hay recursos', async () => {
        montar({ view: 'timeline-day' });
        expect(boton('Cronograma · día')).toBeUndefined();
        expect(titulo()).toBe('Octubre de 2026');
        await wrapper!.setProps({ resources: recursos } as never);
        expect(boton('Cronograma · día')).toBeDefined();
        expect(titulo()).toBe('Miércoles, 14 de octubre de 2026');
    });

    it('Re Pág, Av Pág y T funcionan desde dentro, pero no al escribir', async () => {
        montar({}, { actions: () => h('input', { id: 'busca' }) });
        const celda = wrapper!.find('[data-kore-calendar-cell]');
        await celda.trigger('keydown', { key: 'PageDown' });
        expect(titulo()).toBe('Noviembre de 2026');
        await celda.trigger('keydown', { key: 't' });
        expect(titulo()).toBe('Octubre de 2026');
        await wrapper!.find('#busca').trigger('keydown', { key: 'PageUp' });
        await celda.trigger('keydown', { key: 't', ctrlKey: true });
        expect(titulo()).toBe('Octubre de 2026');
    });

    it('en una pantalla estrecha se abre con `mobileView`', async () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true }));
        montar({ mobileView: 'list' });
        await nextTick();
        expect(wrapper!.find('.kore-calendar-list').exists()).toBe(true);
        expect(wrapper!.emitted('range-change')).toHaveLength(1);
        expect(wrapper!.emitted('range-change')![0]).toMatchObject([{ view: 'list' }]);
        vi.unstubAllGlobals();
    });
});

describe('mes', () => {
    it('hoy es la única parada del tabulador y las flechas mueven dentro', async () => {
        montar();
        const paradas = () => wrapper!.findAll('[data-kore-calendar-cell][tabindex="0"]').map((c) => c.find('.sr-only').text());
        expect(paradas()).toEqual(['miércoles, 14 de octubre de 2026']);
        const hoy = wrapper!.find('[data-kore-calendar-cell][tabindex="0"]');
        (hoy.element as HTMLElement).focus();
        await hoy.trigger('keydown', { key: 'ArrowDown' });
        expect(paradas()).toEqual(['miércoles, 21 de octubre de 2026']);
        expect(document.activeElement?.textContent).toContain('21 de octubre');
        // Al cambiar de mes, el foco sigue en su sitio.
        await wrapper!.find(':focus').trigger('keydown', { key: 'PageDown' });
        expect(document.activeElement?.hasAttribute('data-kore-calendar-cell')).toBe(true);
        expect(paradas()).toEqual(['miércoles, 18 de noviembre de 2026']);
    });

    it('pinta cada evento una vez, con su hora y su color', () => {
        montar({ resources: recursos });
        const eventosPintados = wrapper!.findAll('[data-kore-event]');
        expect(eventosPintados.map((e) => e.text()).sort()).toEqual(['11:00 Taller', '9:00 Daily', 'Feria']);
        const feria = eventosPintados.find((e) => e.text() === 'Feria')!;
        expect(feria.attributes('style')).toContain('--kore-event: var(--kore-chart-3)');
        expect((feria.element.parentElement as HTMLElement).style.getPropertyValue('--kc-span')).toBe('3');
        // Sin color propio, el de su recurso.
        expect(eventosPintados.find((e) => e.text().includes('Taller'))!.attributes('style')).toContain('--kore-success');
    });

    it('lo que no cabe va a «+N más», con todos los del día', async () => {
        const muchos = [1, 2, 3, 4].map((id) => ({ id, title: `Cita ${id}`, start: `2026-10-14 1${id}:00` }));
        montar({ events: muchos, maxEvents: 2 });
        const mas = boton('Ver 2 eventos más del miércoles, 14 de octubre de 2026');
        expect(mas.find('.kore-calendar-more-long').text()).toBe('+2 más');
        await mas.trigger('click');
        await vi.waitFor(() => expect(document.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('Eventos del miércoles, 14 de octubre de 2026'));
        expect(document.querySelectorAll('[role=dialog] [data-kore-event]')).toHaveLength(4);
    });

    it('numera las semanas y respeta el primer día', () => {
        montar({ weekNumbers: true, firstDay: 0 });
        expect(wrapper!.findAll('[role=columnheader]').map((c) => c.text())).toEqual(['Sem.', 'dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']);
        expect(wrapper!.findAll('[role=rowheader] .sr-only')[0]!.text()).toBe('Semana 40');
    });
});

describe('con horas', () => {
    it('coloca cada evento en su columna y marca la hora actual', () => {
        montar({ view: 'week', slotMinTime: '08:00', slotMaxTime: '18:00' });
        const columnas = wrapper!.findAll('[role=cell] > .kore-calendar-slots').map((s) => s.element.parentElement!);
        expect(columnas).toHaveLength(7);
        expect(columnas[0]!.textContent).toContain('Daily');
        const taller = columnas[2]!.querySelector('.kore-calendar-timed') as HTMLElement;
        expect(taller.style.getPropertyValue('--kc-top')).toBe('30');
        expect(taller.style.getPropertyValue('--kc-height')).toBe('20');
        expect(taller.textContent).toContain('11:00 – 13:00');
        expect((columnas[2]!.querySelector('.kore-calendar-now') as HTMLElement).style.getPropertyValue('--kc-top')).toBe('25');
        expect(wrapper!.findAll('.kore-calendar-now')).toHaveLength(1);
        // El de día completo, arriba.
        expect(wrapper!.find('.kore-calendar-month-events').element.closest('[role=row]')!.textContent).toContain('Feria');
    });

    it('la raya de las horas cuadra aunque se empiece a y media', () => {
        montar({ view: 'day', slotMinTime: '08:30' });
        const estilo = (wrapper!.find('.kore-calendar-time-grid').element as HTMLElement).style;
        expect(estilo.getPropertyValue('--kc-hour')).toBe('2');
        expect(estilo.getPropertyValue('--kc-hour-offset')).toBe('0.5');
    });

    it('por recurso, dos niveles de cabecera en cualquier orden', async () => {
        montar({ view: 'resource-week', resources: recursos, showUnassigned: false, hiddenDays: [0, 1, 2, 5, 6] });
        const cabeceras = () => wrapper!.findAll('[role=columnheader]:not([aria-hidden])').map((c) => c.find('[aria-hidden], .truncate').text());
        expect(cabeceras()).toEqual(['Sala A', 'Sala B', 'mié 14', 'jue 15', 'mié 14', 'jue 15']);
        await wrapper!.setProps({ datesAboveResources: true } as never);
        expect(cabeceras()).toEqual(['mié 14', 'jue 15', 'Sala A', 'Sala B', 'Sala A', 'Sala B']);
    });

    it('un evento de fondo tiñe su hueco y se lee, pero no es un evento', () => {
        montar({ view: 'day', events: [{ id: 1, title: 'Comida', start: '2026-10-14 12:00', end: '2026-10-14 18:00', display: 'background' }] });
        const banda = wrapper!.find('.kore-calendar-background');
        expect((banda.element as HTMLElement).style.top).toBe('50%');
        expect((banda.element as HTMLElement).style.height).toBe('25%');
        expect(banda.text()).toBe('Comida');
        expect(wrapper!.find('[data-kore-event]').exists()).toBe(false);
    });
});

describe('agenda', () => {
    it('dice qué parte del evento cae en cada día', () => {
        montar({ view: 'list', events: [{ id: 1, title: 'Guardia', start: '2026-10-12 22:00', end: '2026-10-14 06:00' }] });
        expect(wrapper!.findAll('ul ul li').map((l) => l.text())).toEqual(['22:00 – 0:00Guardia', 'Todo el díaGuardia', '0:00 – 6:00Guardia']);
    });

    it('vacía lo dice, y mientras carga dice que carga', async () => {
        montar({ view: 'list', events: [] });
        expect(wrapper!.find('[role=status]').text()).toBe('No hay eventos en este periodo');
        await wrapper!.setProps({ loading: true } as never);
        expect(wrapper!.find('[role=status]').text()).toBe('Cargando eventos');
    });
});

describe('cronograma', () => {
    const grupos = [...recursos.map((r) => ({ ...r, group: 'Planta 1' })), { id: 'c', title: 'Sala C', group: 'Planta 2' }];

    it('agrupa los recursos y los grupos se pliegan', async () => {
        montar({ view: 'timeline-day', resources: grupos, showUnassigned: false });
        const filas = () => wrapper!.findAll('[role=rowheader]').map((f) => f.text());
        expect(filas()).toEqual(['Planta 12', 'Sala A', 'Sala B', 'Planta 21', 'Sala C']);
        const planta = boton('Mostrar u ocultar Planta 1');
        expect(planta.attributes('aria-expanded')).toBe('true');
        await planta.trigger('click');
        expect(planta.attributes('aria-expanded')).toBe('false');
        expect(filas()).toEqual(['Planta 12', 'Planta 21', 'Sala C']);
    });

    it('con cientos de recursos no los pinta todos, y dice cuántos hay', () => {
        const muchos = Array.from({ length: 500 }, (_, i) => ({ id: i, title: `Sala ${i}` }));
        montar({ view: 'timeline-day', resources: muchos, showUnassigned: false });
        expect(wrapper!.findAll('.kore-calendar-timeline-row').length).toBeLessThan(60);
        expect(wrapper!.find('[role=table]').attributes('aria-rowcount')).toBe('501');
        expect(wrapper!.findAll('.kore-calendar-timeline-row')[3]!.attributes('aria-rowindex')).toBe('5');
    });

    const cita = (id: string, start: string, end: string, extra = {}) => ({ id, title: `Cita ${id}`, start: `2026-10-${start}`, end: `2026-10-${end}`, resourceIds: ['a'], ...extra });
    const hueco = (id: string) => {
        const li = wrapper!.findAll('.kore-calendar-timeline-slot').find((el) => el.text().includes(`Cita ${id}`))!;
        const { style } = li.element as HTMLElement;
        return { left: Number(style.getPropertyValue('--kc-left')), width: Number(style.getPropertyValue('--kc-width')), level: style.getPropertyValue('--kc-level'), li };
    };

    it('por días, cada evento ocupa enteros los suyos', () => {
        montar({ view: 'timeline-week', resources: recursos, events: [cita('1', '14 09:00', '14 09:15'), cita('2', '14 18:00', '14 19:00'), cita('3', '15 23:00', '16 10:00'), cita('4', '15 23:00', '17 10:00'), cita('5', '11 23:00', '12 07:00')] });
        const dia = 100 / 7;
        expect(hueco('1').left).toBeCloseTo(2 * dia, 1);
        expect(hueco('1').width).toBeCloseTo(dia, 1);
        // No chocan a esas horas, pero sus nombres sí.
        expect(hueco('2').level).not.toBe(hueco('1').level);
        // Un turno de noche, el día en que empieza; si ese no se ve, el que se ve.
        expect(hueco('3').width).toBeCloseTo(dia, 1);
        expect(hueco('4').width).toBeCloseTo(3 * dia, 1);
        expect(hueco('5').left).toBe(0);
        expect(hueco('5').width).toBeCloseTo(dia, 1);
        expect(hueco('5').li.get('.kore-calendar-event').attributes('data-continues-before')).toBe('');
        expect(wrapper!.find('.kore-calendar-event-bar').exists()).toBe(false);
    });

    it('por horas, uno corto mide lo que dura y lleva el nombre al lado', () => {
        montar({ view: 'timeline-day', resources: recursos, events: [cita('1', '14 09:00', '14 09:15'), cita('2', '14 09:30', '14 10:30'), cita('3', '14 23:45', '15 00:00')] });
        const barra = hueco('1').li.get('.kore-calendar-event');
        const ancho = Number((barra.element as HTMLElement).style.getPropertyValue('--kc-bar-size'));
        expect(barra.attributes('data-label')).toBe('after');
        expect((hueco('1').width * ancho) / 100).toBeCloseTo((0.25 / 24) * 100, 1);
        // Su nombre no tapa al siguiente.
        expect(hueco('2').level).not.toBe(hueco('1').level);
        expect(hueco('2').li.get('.kore-calendar-event').attributes('data-label')).toBeUndefined();
        // Al final del día ya no cabe detrás.
        expect(hueco('3').li.get('.kore-calendar-event').attributes('data-label')).toBe('before');
    });

    it('la hora de comer no tiñe el día entero, ni en el mes ni en el cronograma', () => {
        const fondos = [cita('comida', '14 14:00', '14 15:00', { display: 'background' }), cita('fiesta', '15', '16', { display: 'background', allDay: true })];
        for (const view of ['month', 'timeline-week']) {
            montar({ view, resources: recursos, events: fondos });
            expect(wrapper!.findAll('.kore-calendar-background').map((el) => el.text())).toEqual(['Cita fiesta']);
            wrapper!.unmount();
        }
        montar({ view: 'timeline-day', resources: recursos, events: fondos });
        expect(wrapper!.findAll('.kore-calendar-background').map((el) => el.text())).toEqual(['Cita comida']);
    });

    it('con la semana por horas, cada día dice su fecha', () => {
        montar({ view: 'timeline-week', resources: recursos, timelineSlotMinutes: 720 });
        expect(wrapper!.findAll('[role=columnheader]').slice(1, 5).map((c) => c.text())).toEqual(['lun 12', '12:00', 'mar 13', '12:00']);
    });
});

describe('eventos', () => {
    it('solo se pueden pulsar si alguien escucha', async () => {
        montar();
        expect(wrapper!.find('[data-kore-event]').attributes('role')).toBeUndefined();
        wrapper!.unmount();
        const pulsar = vi.fn();
        montar({ onEventClick: pulsar });
        const daily = wrapper!.findAll('[data-kore-event]').find((e) => e.text().includes('Daily'))!;
        expect(daily.attributes()).toMatchObject({ role: 'button', tabindex: '0' });
        await daily.trigger('click');
        await daily.trigger('keydown', { key: 'Enter' });
        await daily.trigger('keydown', { key: ' ', repeat: true });
        expect(pulsar).toHaveBeenCalledTimes(2);
        expect(pulsar.mock.calls[0]![0]).toEqual(eventos[0]);
    });

    it('con `url` es un enlace, y uno peligroso no lo es', () => {
        montar({ onEventClick: () => {}, events: [
            { id: 1, title: 'Bien', start: '2026-10-14', url: '/citas/1' },
            { id: 2, title: 'Mal', start: '2026-10-14', url: 'java\nscript:alert(1)' },
        ] });
        const [bien, mal] = wrapper!.findAll('[data-kore-event]');
        expect(bien!.attributes()).toMatchObject({ href: '/citas/1' });
        expect(bien!.attributes('role')).toBeUndefined();
        expect(mal!.attributes('href')).toBeUndefined();
        expect(mal!.attributes('role')).toBe('button');
    });

    it('marca los que chocan y dice con cuáles', async () => {
        const choca = [
            { id: 1, key: 'a', title: 'Uno', start: '2026-10-14 09:00', conflictsWith: ['b', 'c', 'd', 'e'] },
            ...['b', 'c', 'd', 'e'].map((key) => ({ id: key, key, title: key.toUpperCase(), start: '2026-10-14 09:00' })),
        ];
        montar({ events: choca, view: 'day' });
        expect(wrapper!.find('.kore-calendar-conflict').exists()).toBe(false);
        await wrapper!.setProps({ highlightConflicts: true } as never);
        expect(wrapper!.find('.kore-calendar-conflict .sr-only').text()).toBe('En conflicto con «B», «C», «D» y 1 más');
    });

    it('el slot `event` pinta lo de dentro, en todas las vistas', async () => {
        montar({ resources: recursos }, { event: (s: { event: { title: string }; time: string; look: string }) => `${s.look}|${s.event.title}|${s.time}` });
        const textos = () => wrapper!.findAll('li').map((l) => l.text()).filter((t) => t.includes('|Taller|'));
        for (const [vista, look] of [['month', 'dot'], ['week', 'timed'], ['list', 'list'], ['timeline-day', 'bar']]) {
            await wrapper!.setProps({ view: vista } as never);
            expect(textos().at(-1)).toContain(`${look}|Taller|11:00 – 13:00`);
        }
    });

    it('uno que no se entiende se salta y avisa', () => {
        const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
        montar({ events: [...eventos, { id: 9, title: 'Roto', start: 'ayer' }] });
        expect(wrapper!.findAll('[data-kore-event]')).toHaveLength(3);
        expect(aviso.mock.calls[0]![0]).toContain('«9»');
    });

    it('un color que no es un color no llega al estilo', () => {
        montar({ events: [{ id: 1, title: 'X', start: '2026-10-14', color: 'red; background: url(//x)' }] });
        expect(wrapper!.find('[data-kore-event]').attributes('style')).toBeUndefined();
    });
});

describe('ajustes', () => {
    it('la etiqueta manda sobre la aplicación, y un booleano sin poner no la tapa', async () => {
        montar({}, {}, [createKoreCalendar({ locale: 'en-US', weekNumbers: true, firstDay: 0, messages: { week: 'Wk' } })]);
        expect(titulo()).toBe('October 2026');
        expect(wrapper!.find('[role=columnheader]').text()).toBe('Wk');
        await wrapper!.setProps({ locale: 'es', weekNumbers: false } as never);
        expect(titulo()).toBe('Octubre de 2026');
        expect(wrapper!.findAll('[role=columnheader]')).toHaveLength(7);
        expect(boton('Hoy')).toBeDefined();
    });

    it('en otro idioma, las fechas en el suyo y los textos en inglés', () => {
        montar({ locale: 'de' });
        expect(titulo()).toBe('Oktober 2026');
        expect(boton('Today')).toBeDefined();
    });
});

describe('la hora', () => {
    it('con zona manda el reloj; sin ella avanza desde la del servidor', async () => {
        vi.useFakeTimers({ now: new Date('2026-10-14T21:59:30Z') });
        montar({ view: 'day', date: undefined, now: '2026-01-01 00:00', timezone: 'Europe/Madrid' });
        await nextTick();
        expect(titulo()).toBe('Miércoles, 14 de octubre de 2026');
        vi.advanceTimersByTime(60_000);
        await nextTick();
        expect(titulo()).toBe('Jueves, 15 de octubre de 2026');
        wrapper!.unmount();

        montar({ view: 'day', date: undefined, now: '2026-10-14 23:59' });
        expect(titulo()).toBe('Miércoles, 14 de octubre de 2026');
        vi.advanceTimersByTime(120_000);
        await nextTick();
        expect(titulo()).toBe('Jueves, 15 de octubre de 2026');
        wrapper!.unmount();
        expect(vi.getTimerCount()).toBe(0);
        wrapper = undefined;
        vi.useRealTimers();
    });
});

it('se pinta en el servidor y se hidrata sin diferencias, en todas las vistas', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const view of ['month', 'week', 'list', 'resource-week', 'timeline-day', 'timeline-month']) {
        const crear = () => createSSRApp({ render: () => h(KoreCalendar as never, { view, events: eventos, resources: recursos, date: '2026-10-14', now: NOW, maxEvents: 1 }) }).use(createKoreUi());
        const caja = document.createElement('div');
        caja.innerHTML = await renderToString(crear());
        expect(caja.textContent).toMatch(/Taller|Feria/);
        const app = crear();
        app.mount(caja);
        await nextTick();
        app.unmount();
    }
    expect([...aviso.mock.calls, ...error.mock.calls].flat().filter((m) => /hydrat/i.test(String(m)))).toEqual([]);
});
