/** `useCalendarVisit`: varias visitas a la vez. */
import { createKoreUi } from '@kore-ui/vue';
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
vi.mock('@inertiajs/vue3', () => {
    const visit = (method: string, url: string, options: any): void => {
        const visita: Visita = { url: new URL(url, location.origin), only: options.only ?? [], replace: options.replace, method, async: Boolean(options.async), prefetch: false, interrupted: false, options };
        if (!avisa('before', visita)) return;
        // Como Inertia: una visita normal corta la anterior.
        if (!visita.async && enCurso) acaba(enCurso, true);
        visitas.push(visita);
        if (!visita.async) enCurso = visita;
        options.onCancelToken?.({ cancel: () => acaba(visita) });
        options.onStart?.(visita);
        avisa('start', visita);
    };
    return { usePage: () => pagina, router: {
        get: (url: string, _: unknown, options: any) => visit('get', url, options),
        post: (url: string, _: unknown, options: any) => visit('post', url, options),
        reload: (options: any) => visit('reload', pagina.url, { ...options, async: true }),
        on(name: string, listener: (event: any) => void) {
            const oye = (event: Event) => void (listener(event) as unknown === false && event.preventDefault());
            document.addEventListener(`inertia:${name}`, oye);
            return () => document.removeEventListener(`inertia:${name}`, oye);
        },
    } };
});

const datos = (): KoreCalendarPage => ({ view: 'month', date: '2026-10-14 00:00:00', events: [] });
let montado: VueWrapper | undefined;
let kore: ReturnType<typeof createKoreUi>;
function montar(...opciones: KoreCalendarVisitOptions[]) {
    const citas: ReturnType<typeof useCalendarVisit>[] = [];
    kore = createKoreUi();
    montado = mount(defineComponent({
        setup() {
            citas.push(...opciones.map((o) => useCalendarVisit(datos, o)));
            return () => null;
        },
    }), { global: { plugins: [kore] } });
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

const mueve = { request: { action: 'move' } } as any;
const guarda = (visita: Visita): void => {
    visita.options.onSuccess();
    acaba(visita);
};
const metodos = () => visitas.map(({ method }) => method);

it('navegar espera a que se guarde, y no lo corta', async () => {
    const [a] = montar({ action: '/guardar', only: ['a'] });
    const hecho = a!.action!(mueve);
    await flushPromises();
    a!['onUpdate:date']('2026-11-01');
    await flushPromises();
    // Ya se enseña lo pedido, aunque aún no se haya enviado.
    expect([metodos(), a!.date, a!.loading]).toEqual([['post'], '2026-11-01', true]);
    guarda(visitas[0]!);
    await hecho;
    await flushPromises();
    expect(metodos()).toEqual(['post', 'get']);
    acaba(visitas[1]!);
    expect(a!.loading).toBe(false);
});

it('guardar espera a que llegue lo que se ha pedido, y busca el evento donde estaba', async () => {
    const [a] = montar({ action: '/guardar' });
    a!['onUpdate:view']('week');
    await flushPromises();
    void a!.action!(mueve);
    await flushPromises();
    expect(metodos()).toEqual(['get']);
    acaba(visitas[0]!);
    await flushPromises();
    expect(metodos()).toEqual(['get', 'post']);
    expect(visitas[1]!.url.search).toBe('?view=month&date=2026-10-14');
    guarda(visitas[1]!);
});

it('si otra visita corta el guardado, vuelve a pedir los datos en vez de decir que falló', async () => {
    const [a] = montar({ action: '/guardar', only: ['a'] });
    const hecho = a!.action!(mueve).catch((error: Error) => error.name);
    await flushPromises();
    const otra = { url: new URL('/citas?q=2', location.origin), only: [], method: 'get', replace: false, async: false, prefetch: false } as unknown as Visita;
    otra.options = { onFinish: () => {} };
    acaba(visitas[0]!, true);
    avisa('start', otra);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(metodos()).toEqual(['post']);
    acaba(otra);
    await flushPromises();
    expect(metodos()).toEqual(['post', 'reload']);
    expect(visitas[1]!.only).toEqual(['a']);
    acaba(visitas[1]!);
    expect(await hecho).toBe('AbortError');
});

it('un error del servidor sí falla, y no deja esperando a nadie', async () => {
    const [a] = montar({ action: '/guardar' });
    const hecho = a!.action!(mueve).catch((error: Error) => error.message);
    await flushPromises();
    a!['onUpdate:view']('week');
    visitas[0]!.options.onError({ evento: 'No' });
    acaba(visitas[0]!);
    expect(await hecho).toBe('No');
    await flushPromises();
    expect(metodos()).toEqual(['post', 'get']);
});

it('si se cae la red al guardar, no dice que falló: puede haberse guardado', async () => {
    const [a] = montar({ action: '/guardar', only: ['a'] });
    const hecho = a!.action!(mueve).catch((error: Error) => [error.name, error.message]);
    await flushPromises();
    visitas[0]!.options.onNetworkError(new Error('Network error'));
    acaba(visitas[0]!);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(metodos()).toEqual(['post', 'reload']);
    acaba(visitas[1]!);
    expect(await hecho).toEqual(['AbortError', 'network']);
});

it('si no se pueden pedir otros días, lo dice', async () => {
    const [a] = montar({});
    const error = vi.spyOn(kore.toast, 'error');
    a!['onUpdate:date']('2026-11-01');
    await flushPromises();
    visitas[0]!.options.onNetworkError(new Error('Network error'));
    acaba(visitas[0]!);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('conexión'), expect.anything());
    expect(a!.date).toBe('2026-10-14 00:00:00');
});
