/** `KoreCalendar` con el servidor: cambiar de vista o de fecha es una visita de Inertia y queda en la dirección. */
import { visitAsync } from '@kore-ui/vue/inertia';
import { router, usePage } from '@inertiajs/vue3';
import { computed, onMounted, reactive, shallowRef } from 'vue';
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
    truncated?: boolean;
}

type VisitOptions = NonNullable<Parameters<typeof router.get>[2]>;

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
    visit?: Omit<VisitOptions, 'only' | 'onStart' | 'onSuccess' | 'onError' | 'onFinish'>;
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
    const { viewParam = 'view', dateParam = 'date' } = options;
    /** Lo que se ha pedido y aún no ha llegado: el calendario lo enseña ya. */
    const wanted = shallowRef<{ view?: KoreCalendarView; date?: string } | null>(null);
    let last = 0;
    let isQueued = false;
    // `KoreCalendar` pide su vista de móvil al montarse, antes que quien lo contiene.
    let isMounted = false;
    onMounted(() => (isMounted = true));

    function go(patch: { view?: KoreCalendarView; date?: string }): void {
        wanted.value = { ...wanted.value, ...patch };
        if (isQueued) return;
        isQueued = true;
        const replace = !isMounted;
        // La vista y la fecha a la vez son una sola visita.
        queueMicrotask(() => {
            isQueued = false;
            const visit = ++last;
            const { view, date } = { ...source(), ...wanted.value };
            const url = new URL(page.url, location.origin);
            url.searchParams.set(viewParam, view);
            url.searchParams.set(dateParam, date.slice(0, 10));
            const settle = (): void => void (visit === last && (wanted.value = null));
            visitAsync((callbacks) => router.get(url.pathname + url.search + url.hash, {}, {
                preserveState: true,
                preserveScroll: true,
                replace,
                ...options.visit,
                ...(options.only ? { only: options.only } : {}),
                ...callbacks,
            })).then(settle, settle);
        });
    }

    /** Con la vista y la fecha, el servidor busca el evento entre los que se están viendo. */
    function save({ request }: KoreCalendarChange<Meta>): Promise<void> {
        const url = new URL(options.action!, location.href);
        const { view, date } = shown.value;
        url.searchParams.set(viewParam, view);
        url.searchParams.set(dateParam, date.slice(0, 10));
        return visitAsync((callbacks) => router.post(url.pathname + url.search, request, {
            preserveState: true,
            preserveScroll: true,
            ...options.visit,
            ...(options.only ? { only: options.only } : {}),
            ...callbacks,
        }));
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
        truncated: pick('truncated'),
        action: options.action ? save : undefined,
        loading: computed(() => wanted.value !== null),
        mobileView: hasView ? null : options.mobileView ?? null,
        'onUpdate:view': (view?: KoreCalendarView) => view && go({ view }),
        'onUpdate:date': (date?: string) => date && go({ date }),
    }) as unknown as KoreCalendarVisit<Meta>;
}
