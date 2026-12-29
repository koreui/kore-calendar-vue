/** `useCalendarVisit`: varias visitas a la vez. */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, reactive } from 'vue';
import { useCalendarVisit, type KoreCalendarPage, type KoreCalendarVisitOptions } from '../src/inertia';

interface Visita { url: URL; only: string[]; replace: boolean; method: string; async: boolean; prefetch: boolean; interrupted: boolean; options: any }
const pagina = reactive({ url: '/citas?q=1' });
let visitas: Visita[] = [];
let isVetada = false;
let enCurso: Visita | null = null;
const avisa = (name: string, visit: unknown): boolean => document.dispatchEvent(new CustomEvent(`inertia:${name}`, { cancelable: true, detail: { visit } }));
const acaba = (visita: Visita, interrupted = false): void => {
    Object.assign(visita, { interrupted });
    if (enCurso === visita) enCurso = null;
    visita.options.onFinish(visita);
    avisa('finish', visita);
};
vi.mock('@inertiajs/vue3', () => ({
    usePage: () => pagina,
    router: {
        get(url: string, _: unknown, options: any) {
            const visita: Visita = { url: new URL(url, location.origin), only: options.only ?? [], replace: options.replace, method: 'get', async: Boolean(options.async), prefetch: false, interrupted: false, options };
            if (!avisa('before', visita)) return;
            // Como Inertia: una visita normal corta la anterior.
            if (!visita.async && enCurso) acaba(enCurso, true);
            visitas.push(visita);
            if (!visita.async) enCurso = visita;
            options.onCancelToken?.({ cancel: () => acaba(visita) });
            avisa('start', visita);
        },
        on(name: string, listener: (event: any) => void) {
            const oye = (event: Event) => void (listener(event) as unknown === false && event.preventDefault());
            document.addEventListener(`inertia:${name}`, oye);
            return () => document.removeEventListener(`inertia:${name}`, oye);
        },
    },
}));

const datos = (): KoreCalendarPage => ({ view: 'month', date: '2026-10-14 00:00:00', events: [] });
let montado: VueWrapper | undefined;
function montar(...opciones: KoreCalendarVisitOptions[]) {
    const citas: ReturnType<typeof useCalendarVisit>[] = [];
    montado = mount(defineComponent({
        setup() {
            citas.push(...opciones.map((o) => useCalendarVisit(datos, o)));
            return () => null;
        },
    }));
    return citas;
}
const veta = (event: Event): void => void (isVetada && event.preventDefault());

beforeEach(() => {
    visitas = [];
    isVetada = false;
    enCurso = null;
    document.addEventListener('inertia:before', veta);
});
afterEach(() => {
    montado?.unmount();
    document.removeEventListener('inertia:before', veta);
});

const DOS = [{ only: ['a'] }, { only: ['b'], viewParam: 'v2', dateParam: 'd2' }];

it('el segundo calendario pide también lo que esperaba el primero', async () => {
    const [a, b] = montar(...DOS);
    a!['onUpdate:date']('2026-11-01');
    await flushPromises();
    b!['onUpdate:view']('week');
    await flushPromises();
    expect(visitas[1]!.url.search).toBe('?q=1&view=month&date=2026-11-01&v2=week&d2=2026-10-14');
    expect(visitas[1]!.only).toEqual(['b', 'a']);
    // El primero sigue enseñando lo que pidió hasta que llegue.
    expect([a!.date, a!.loading, b!.loading]).toEqual(['2026-11-01', true, true]);
    acaba(visitas[1]!);
    expect([a!.loading, b!.loading, a!.date]).toEqual([false, false, '2026-10-14 00:00:00']);
});

it('las vistas de móvil de los dos caben en una visita y no dejan paso en el historial', async () => {
    const [a, b] = montar(...DOS);
    a!['onUpdate:view']('list');
    b!['onUpdate:view']('list');
    await flushPromises();
    expect(Object.fromEntries(visitas.at(-1)!.url.searchParams)).toMatchObject({ view: 'list', v2: 'list' });
});

it('con `async`, la respuesta lenta no pisa a la última', async () => {
    const [a] = montar({ visit: { async: true } });
    const cancelada = vi.fn();
    a!['onUpdate:date']('2026-11-01');
    await flushPromises();
    document.addEventListener('inertia:finish', cancelada, { once: true });
    a!['onUpdate:date']('2026-12-01');
    await flushPromises();
    expect(cancelada).toHaveBeenCalledOnce();
    expect([a!.date, a!.loading]).toEqual(['2026-12-01', true]);
    acaba(visitas[1]!);
    expect(a!.loading).toBe(false);
});

it('una visita que se impide lo deja como estaba', async () => {
    const [a] = montar({});
    isVetada = true;
    a!['onUpdate:view']('week');
    await flushPromises();
    expect([a!.view, a!.loading, visitas.length]).toEqual(['month', false, 0]);
});

it('no corta un enlace a otra página que se acaba de pulsar', async () => {
    const [a] = montar({});
    avisa('start', { url: new URL('/otra', location.origin), only: [], method: 'get', replace: false, async: false, prefetch: false });
    a!['onUpdate:view']('week');
    await flushPromises();
    expect([a!.loading, visitas.length]).toEqual([false, 0]);
});
