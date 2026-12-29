/** `KoreCalendar` con el servidor: cambiar de vista o de fecha es una visita de Inertia y queda en la dirección. */
import { useToast } from '@kore-ui/vue';
import { visitAsync } from '@kore-ui/vue/inertia';
import { router, usePage } from '@inertiajs/vue3';
import { computed, onBeforeUnmount, onMounted, reactive, shallowRef } from 'vue';
import { useCalendarSettings } from '../config';
import type { KoreCalendarEvent } from '../data/events';
import type { KoreCalendarResource } from '../data/resources';
import type { KoreCalendarChange } from '../interaction/changes';
import type { KoreCalendarRules } from '../interaction/rules';
import type { KoreBusinessHours } from '../time/hours';
import type { KoreCalendarView } from '../time/view';

/** Lo que devuelve `Calendar::page` en Rust. */
export interface KoreCalendarPage<Meta = unknown> {
    view: KoreCalendarView;
    date: string;
    timezone?: string;
    now?: string;
    events: readonly KoreCalendarEvent<Meta>[];
    resources?: readonly KoreCalendarResource[];
    businessHours?: KoreBusinessHours;
    rules?: KoreCalendarRules;
    highlightConflicts?: boolean;
    truncated?: boolean;
}

type VisitOptions = NonNullable<Parameters<typeof router.get>[2]>;
type Visit = Parameters<NonNullable<VisitOptions['onFinish']>>[0];

export interface KoreCalendarVisitOptions {
    /** Las props que hay que volver a pedir: `['calendario']`. Sin ellas, todas. */
    only?: string[];
    viewParam?: string;
    dateParam?: string;
    /** La ruta que guarda los cambios: recibe por POST lo que lee `Request`, con la vista y la fecha en la dirección. */
    action?: string;
    /** La vista con la que se abre en una pantalla estrecha, si la dirección no dice otra. */
    mobileView?: KoreCalendarView;
    /** Lo demás que admite `router.get`. */
    visit?: Omit<VisitOptions, 'only' | 'replace' | 'onStart' | 'onSuccess' | 'onError' | 'onFinish' | 'onCancelToken'>;
}

export type KoreCalendarVisit<Meta = unknown> = KoreCalendarPage<Meta> & {
    loading: boolean;
    mobileView: KoreCalendarView | null;
    action: ((change: KoreCalendarChange<Meta>) => Promise<void>) | undefined;
    'onUpdate:view': (view?: KoreCalendarView) => void;
    'onUpdate:date': (date?: string) => void;
};

/**
 *   const calendario = useCalendarVisit(() => props.calendario, { only: ['calendario'] });
 *   <KoreCalendar v-bind="calendario" />
 */
export function useCalendarVisit<Meta = unknown>(source: () => KoreCalendarPage<Meta>, options: KoreCalendarVisitOptions = {}): { readonly [K in keyof KoreCalendarVisit<Meta>]: KoreCalendarVisit<Meta>[K] } {
    const page = usePage();
    const toast = useToast();
    const settingsOf = useCalendarSettings();
    const { viewParam = 'view', dateParam = 'date' } = options;
    /** Lo que se ha pedido y aún no ha llegado: el calendario lo enseña ya. */
    const wanted = shallowRef<{ view?: KoreCalendarView; date?: string } | null>(null);
    let last = 0;
    let isQueued = false;
    let cancel: (() => void) | undefined;
    /** La página que se está pidiendo, sea de este calendario, de otro o de un enlace. */
    let target: Visit | null = null;
    let isInterrupted = false;
    // `KoreCalendar` pide su vista de móvil al montarse, antes que quien lo contiene.
    let isMounted = false;
    let isAlive = true;
    /** Los cambios que se están guardando. Navegar los cortaría, y guardar cortaría la navegación: van por turnos. */
    let saving = 0;
    let waiting: (() => void)[] = [];
    const wake = (): void => {
        const all = waiting;
        waiting = [];
        for (const resume of all) resume();
    };
    async function until(isFree: () => boolean): Promise<void> {
        while (!isFree()) await new Promise<void>((resolve) => waiting.push(resolve));
    }
    const isIdle = (): boolean => !isAlive || (!target && !wanted.value);

    const stops: (() => void)[] = [];
    const isMain = (visit: Visit): boolean => !visit.async && !visit.prefetch;
    onMounted(() => {
        isMounted = true;
        stops.push(
            router.on('start', ({ detail: { visit } }) => {
                if (isMain(visit as Visit)) target = visit.method === 'get' ? (visit as Visit) : null;
            }),
            router.on('finish', ({ detail: { visit } }) => {
                if (!isMain(visit as Visit)) return;
                target = null;
                // La que ocupó el sitio de la nuestra ya ha llegado.
                if (isInterrupted && !(visit as Visit).interrupted) settle();
                wake();
            }),
        );
    });
    onBeforeUnmount(() => {
        isAlive = false;
        stops.forEach((stop) => stop());
        wake();
    });

    function settle(): void {
        isInterrupted = false;
        wanted.value = null;
        wake();
    }

    function go(patch: { view?: KoreCalendarView; date?: string }): void {
        wanted.value = { ...wanted.value, ...patch };
        if (isQueued) return;
        isQueued = true;
        const replace = !isMounted;
        // La vista y la fecha a la vez son una sola visita.
        queueMicrotask(async () => {
            await until(() => !isAlive || !saving);
            isQueued = false;
            // Un enlace que se acaba de pulsar manda más.
            if (!isAlive || (target && target.url.pathname !== page.url.split(/[?#]/)[0])) return settle();
            const visit = ++last;
            const { view, date } = shown.value;
            // Otro calendario de la página puede estar a la espera: esta visita lo cancela, así que pide lo de los dos.
            const url = new URL(target ? target.url.href : page.url, location.origin);
            url.searchParams.set(viewParam, view);
            url.searchParams.set(dateParam, date.slice(0, 10));
            const only = options.only && !(target && !target.only.length) ? [...new Set([...options.only, ...(target?.only ?? [])])] : undefined;
            // Las asíncronas no se cancelan entre sí, y la más lenta pisaría a la última.
            if (options.visit?.async) cancel?.();
            // Una visita que un `before` impide no llama a nada, ni a `onFinish`.
            const before: Event[] = [];
            const onBefore = (event: Event): void => void before.push(event);
            document.addEventListener('inertia:before', onBefore);
            router.get(url.pathname + url.search + url.hash, {}, {
                preserveState: true,
                preserveScroll: true,
                ...options.visit,
                ...(only ? { only } : {}),
                // Si se cancela una visita que iba a dejar su paso en el historial, lo deja esta.
                replace: replace && !(target && !target.replace),
                onCancelToken: (token) => (cancel = token.cancel),
                // Vuelve a los días que había: hay que decir por qué.
                onNetworkError: options.visit?.onNetworkError ?? (() => void toast.error(settingsOf({}).messages.navigation_failed, { key: 'kore-calendar-navigation' })),
                onFinish: (done) => {
                    if (visit !== last) return;
                    cancel = undefined;
                    if (done.interrupted) isInterrupted = true;
                    else settle();
                },
            });
            document.removeEventListener('inertia:before', onBefore);
            if (!before.some((event) => !event.defaultPrevented) && visit === last) settle();
        });
    }

    /** Con la vista y la fecha, el servidor busca el evento entre los que se están viendo. */
    async function save({ request }: KoreCalendarChange<Meta>): Promise<void> {
        const url = new URL(options.action!, location.href);
        // Las de los eventos que hay a la vista, no las que se acaban de pedir.
        const { view, date } = source();
        url.searchParams.set(viewParam, view);
        url.searchParams.set(dateParam, date.slice(0, 10));
        const only = options.only ? { only: options.only } : {};
        await until(isIdle);
        let isCut = false;
        let isOffline = false;
        saving++;
        try {
            await visitAsync((callbacks) => router.post(url.pathname + url.search, request as unknown as Parameters<typeof router.post>[1], {
                preserveState: true,
                preserveScroll: true,
                ...options.visit,
                ...only,
                ...callbacks,
                onNetworkError: (error) => {
                    isOffline = true;
                    return options.visit?.onNetworkError?.(error);
                },
                onFinish: (visit) => {
                    isCut = visit.interrupted || isOffline;
                    callbacks.onFinish();
                },
            }));
        } catch (error) {
            if (!isCut) throw error;
            // La ha cortado otra visita, o la red, después de salir: puede haberse guardado. Se vuelve a preguntar.
            await new Promise((resolve) => setTimeout(resolve));
            await until(isIdle);
            if (isAlive) await new Promise<void>((resolve) => router.reload({ ...only, onFinish: () => resolve() }));
            throw new DOMException(isOffline ? 'network' : '', 'AbortError');
        } finally {
            saving--;
            wake();
        }
    }

    const hasView = new URLSearchParams(page.url.split('?')[1]).has(viewParam);
    const shown = computed(() => ({ ...source(), ...wanted.value }));
    const pick = <K extends keyof KoreCalendarPage<Meta>>(key: K) => computed(() => shown.value[key]);
    return reactive({
        view: pick('view'),
        date: pick('date'),
        timezone: pick('timezone'),
        now: pick('now'),
        events: pick('events'),
        resources: pick('resources'),
        businessHours: pick('businessHours'),
        rules: pick('rules'),
        highlightConflicts: pick('highlightConflicts'),
        truncated: pick('truncated'),
        action: options.action ? save : undefined,
        loading: computed(() => wanted.value !== null),
        mobileView: hasView ? null : options.mobileView ?? null,
        'onUpdate:view': (view?: KoreCalendarView) => view && go({ view }),
        'onUpdate:date': (date?: string) => date && go({ date }),
    }) as unknown as KoreCalendarVisit<Meta>;
}
