/** Lo que comparten las piezas de un calendario. */
import { inject, type InjectionKey, type Slot } from 'vue';
import type { ResolvedSettings } from '../config';
import type { CalendarItem, KoreCalendarEvent } from '../data/events';
import type { KoreCalendarResource } from '../data/resources';
import type { CalendarFormatter } from '../format';
import type { Lane, Preview } from '../interaction/lanes';
import type { KoreCalendarMessages } from '../locale/es';

export interface CalendarContext {
    readonly settings: ResolvedSettings;
    readonly formatter: CalendarFormatter;
    text(key: keyof KoreCalendarMessages, values?: Record<string, string | number>): string;
    /** Su título, o «(Sin título)». */
    titleOf(item: Pick<CalendarItem, 'event'>): string;
    /** Lo que se pone en `style`. */
    colorOf(item: CalendarItem): Record<string, string> | undefined;
    resourceColor(resource: KoreCalendarResource): Record<string, string> | undefined;
    /** Con qué choca, dicho con palabras. `null` si no choca o no se marcan. */
    conflictLabel(item: CalendarItem): string | null;
    /** Alguien escucha `event-click`, o se abre su formulario. */
    isClickable(item: CalendarItem): boolean;
    click(item: CalendarItem, native: Event): void;
    /** Se puede cambiar o crear algo: las vistas dicen dónde se suelta cada cosa. */
    readonly isInteractive: boolean;
    readonly isCreatable: boolean;
    /** A qué se ajusta lo que se arrastra, en segundos. */
    readonly snap: number;
    canMove(item: CalendarItem): boolean;
    canResize(item: CalendarItem): boolean;
    readonly preview: Preview | null;
    /** Ahí no cabe. */
    readonly isInvalid: boolean;
    readonly heldKey: string | null;
    /** De qué carril se ha cogido. */
    readonly heldLane: Lane | null;
    isSaving(key: string): boolean;
    /** Los textos de ayuda del teclado. */
    readonly helpId: string;
    readonly createHelpId: string;
    readonly eventSlot: Slot<KoreCalendarEventSlot> | undefined;
}

export interface KoreCalendarEventSlot<Meta = unknown> {
    event: KoreCalendarEvent<Meta>;
    /** `9:00 – 10:30`. Vacío si es de día completo. */
    time: string;
    look: EventLook;
}

/** `bar`: una barra. `dot`: un punto y la hora. `timed`: un bloque en su hora. `list`: una línea de la agenda. */
export type EventLook = 'bar' | 'dot' | 'timed' | 'list';

export const CALENDAR_CONTEXT: InjectionKey<CalendarContext> = Symbol('kore-calendar-context');

export function useCalendarContext(): CalendarContext {
    const context = inject(CALENDAR_CONTEXT);
    if (!context) throw new Error('[kore-calendar] Esta pieza solo funciona dentro de <KoreCalendar>.');
    return context;
}
