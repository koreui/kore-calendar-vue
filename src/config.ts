/** Los ajustes de un calendario: los de fábrica, los de la aplicación y los de cada etiqueta. */
import { useKoreConfig } from '@kore-ui/vue';
import { inject, type InjectionKey, type Plugin } from 'vue';
import type { KoreCalendarFormats } from './format';
import { en } from './locale/en';
import { es, type KoreCalendarMessages } from './locale/es';
import { KORE_CALENDAR_VIEWS, type KoreCalendarView } from './time/view';

export interface KoreCalendarSettings {
    /** Las vistas que se pueden elegir. Las que son por recurso solo salen si hay recursos. */
    views?: readonly KoreCalendarView[];
    /** La vista con la que se abre en una pantalla estrecha. */
    mobileView?: KoreCalendarView | null;
    /** `es`, `en-US`. El de `createKoreUi` si no se dice. */
    locale?: string;
    formats?: Partial<KoreCalendarFormats>;
    /** 0 es domingo. */
    firstDay?: number;
    /** Los días de la semana que no se enseñan. */
    hiddenDays?: readonly number[];
    /** El número de cada semana en la vista de mes. `january`: la 1 es la del 1 de enero. */
    weekNumbers?: boolean | 'iso' | 'january';
    /** Eventos por día en la vista de mes; el resto, en «+N más». */
    maxEvents?: number | null;
    /** Lo mismo, contando la línea de «+N más». */
    maxEventRows?: number | null;
    /** El mes ocupa siempre seis semanas. */
    fixedWeeks?: boolean;
    /** Los eventos de los días de relleno de un mes. */
    showNonCurrentDates?: boolean;
    slotMinutes?: number;
    /** `08:00`. */
    slotMinTime?: string;
    /** `20:00`. Puede pasar de las 24:00: `26:00`. */
    slotMaxTime?: string;
    /** Dónde se abre una vista por horas si no se ve la hora actual. */
    scrollTime?: string;
    /** Minutos que ocupa como poco un evento. */
    eventMinMinutes?: number;
    /** Hasta cuántos minutos va en una sola línea. */
    eventShortMinutes?: number;
    /** Un evento que acaba de madrugada antes de esta hora no ocupa el día siguiente. */
    nextDayThreshold?: string;
    /** Lo que dura un evento sin final. */
    defaultMinutes?: number;
    defaultAllDayDays?: number;
    allDayMaxRows?: number | null;
    /** Los eventos a la vez se montan un poco unos sobre otros. */
    slotEventOverlap?: boolean;
    /** Eventos uno al lado de otro, como mucho; el resto, en «+N más». `auto`: los que se puedan leer. `null`: todos. */
    maxStack?: number | 'auto' | null;
    /** Por recurso: los que no tienen ninguno, o uno que no existe, en «Sin recurso». */
    showUnassigned?: boolean;
    /** Por recurso: la fecha arriba y los recursos debajo. */
    datesAboveResources?: boolean;
    /** La ranura de los cronogramas. Un número vale para todos. */
    timelineSlotMinutes?: number | Partial<Record<KoreCalendarView, number>>;
    /** A partir de cuántas filas el cronograma solo pinta las que se ven. */
    virtualizeAfter?: number;
    /** Campos separados por comas; con `-`, al revés. Uno desconocido se busca en `meta`. */
    eventOrder?: string;
    eventOrderStrict?: boolean;
    nowIndicator?: boolean;
    /** Marca los eventos que se solapan. */
    highlightConflicts?: boolean;
}

export type ResolvedSettings = Required<KoreCalendarSettings>;

const DEFAULTS: Omit<ResolvedSettings, 'locale' | 'firstDay'> = {
    views: KORE_CALENDAR_VIEWS,
    mobileView: null,
    formats: {},
    hiddenDays: [],
    weekNumbers: false,
    maxEvents: null,
    maxEventRows: null,
    fixedWeeks: true,
    showNonCurrentDates: true,
    slotMinutes: 30,
    slotMinTime: '00:00',
    slotMaxTime: '24:00',
    scrollTime: '08:00',
    eventMinMinutes: 15,
    eventShortMinutes: 30,
    nextDayThreshold: '00:00',
    defaultMinutes: 60,
    defaultAllDayDays: 1,
    allDayMaxRows: 5,
    slotEventOverlap: true,
    maxStack: 'auto',
    showUnassigned: true,
    datesAboveResources: false,
    timelineSlotMinutes: { 'timeline-day': 60, 'timeline-week': 1440, 'timeline-month': 1440 },
    virtualizeAfter: 100,
    eventOrder: 'start,-duration,allDay,title',
    eventOrderStrict: false,
    nowIndicator: true,
    highlightConflicts: false,
};

export interface KoreCalendarOptions extends KoreCalendarSettings {
    /** Los textos que quieras cambiar. */
    messages?: Partial<KoreCalendarMessages>;
}

const KORE_CALENDAR: InjectionKey<KoreCalendarOptions> = Symbol('kore-calendar');

/** Opcional: los ajustes de todos los calendarios de la aplicación. */
export const createKoreCalendar = (options: KoreCalendarOptions = {}): Plugin => ({
    install: (app) => void app.provide(KORE_CALENDAR, options),
});

const defined = <T extends object>(values: T): Partial<T> =>
    Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Partial<T>;

export function useCalendarSettings(): (own: KoreCalendarSettings) => { settings: ResolvedSettings; messages: KoreCalendarMessages } {
    const { datepicker } = useKoreConfig().form;
    const { messages = {}, ...options } = inject(KORE_CALENDAR, {});
    return (own) => {
        const settings = {
            ...DEFAULTS,
            locale: datepicker.locale,
            firstDay: datepicker.startOfWeek,
            ...defined(options),
            ...defined(own),
        } as ResolvedSettings;
        settings.locale = settings.locale.replaceAll('_', '-');
        if (!(settings.slotMinutes >= 1)) settings.slotMinutes = DEFAULTS.slotMinutes;
        return { settings, messages: { ...(/^es\b/i.test(settings.locale) ? es : en), ...messages } };
    };
}
