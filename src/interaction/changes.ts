/** Guardar un cambio: se ve ya en su sitio, se manda de uno en uno y, si no se puede, vuelve. */
import { useToast } from '@kore-ui/vue';
import { computed, nextTick, shallowRef, type ComputedRef } from 'vue';
import type { CalendarContext } from '../composables/calendar-context';
import type { CalendarItem, KoreCalendarEvent } from '../data/events';
import { addDays, formatDate, formatMarker, type Marker } from '../time/marker';
import type { KoreCalendarMessages } from '../locale/es';
import { checkPlacement, decide, type Board, type GestureRequest, type KoreCalendarRejection, type Placement } from './rules';

export type KoreCalendarScope = 'this' | 'following' | 'all';

/** Lo que lee `Request` en Rust. */
export type KoreCalendarRequest =
    | { action: 'move'; key: string; start: string; allDay: boolean; resourceId: string | null; fromResourceId: string | null; scope?: KoreCalendarScope }
    | { action: 'resize'; key: string; edge: string; fromStart: boolean; scope?: KoreCalendarScope }
    | { action: 'undo' };

export interface KoreCalendarChange<Meta = unknown> {
    type: 'move' | 'resize' | 'undo';
    /** Como estaba. */
    event: KoreCalendarEvent<Meta>;
    /** Dónde queda: `2026-10-12 09:00`, o `2026-10-12` si es de día completo. */
    start: string;
    end: string;
    allDay: boolean;
    resourceIds: (string | number)[];
    /** Para `Request` de Rust, tal cual. */
    request: KoreCalendarRequest;
}

const write = (at: Marker, allDay: boolean): string => (allDay ? formatDate(at) : formatMarker(at).replace(/:00$/, ''));

/** Un rechazo del crate llega como JSON; lo demás es un mensaje para el usuario. */
function readRejection(error: unknown): KoreCalendarRejection | string {
    const message = error instanceof Error ? error.message : '';
    try {
        const parsed: unknown = JSON.parse(message);
        if (parsed && typeof parsed === 'object' && 'code' in parsed) return parsed as KoreCalendarRejection;
    } catch { /* No era JSON. */ }
    return message;
}

const REASONS: Partial<Record<KoreCalendarRejection['code'], keyof KoreCalendarMessages>> = {
    not_editable: 'not_editable',
    resource_locked: 'resource_locked',
    out_of_range: 'out_of_range',
    not_found: 'event_not_found',
    resource_not_found: 'resource_not_found',
    invalid_duration: 'invalid_duration',
    invalid: 'invalid_change',
    fixed_rule: 'fixed_rule',
};

export interface ChangeSettings {
    /** Los eventos como los da el padre. */
    base: ComputedRef<CalendarItem[]>;
    board: ComputedRef<Board>;
    context: Pick<CalendarContext, 'text' | 'formatter'>;
    /** El id de un recurso como lo escribió quien lo dio. */
    resourceId: (id: string) => string | number;
    action: () => ((change: KoreCalendarChange) => unknown) | undefined;
    isUndoable: () => boolean;
    /** `null` si no se elige. */
    askScope: (item: CalendarItem, type: 'move' | 'resize') => Promise<KoreCalendarScope | null>;
    announce: (text: string) => void;
    onEvents: (replace: (events: readonly KoreCalendarEvent[]) => KoreCalendarEvent[]) => void;
    onChange: (change: KoreCalendarChange) => void;
    onError: (error: unknown, change: KoreCalendarChange) => void;
}

export function useCalendarChanges(settings: ChangeSettings) {
    const { base, board, context } = settings;
    const { text } = context;
    const toast = useToast();

    /** Lo que ya se ve en otro sitio y aún no está guardado, por su clave. */
    const patches = shallowRef<ReadonlyMap<string, Placement>>(new Map());
    const patch = (key: string, placement: Placement | null): void => {
        const next = new Map(patches.value);
        if (placement) next.set(key, placement);
        else next.delete(key);
        patches.value = next;
    };
    const items = computed(() => (patches.value.size
        ? base.value.map((item) => {
            const placement = patches.value.get(item.key);
            return placement ? { ...item, ...placement } : item;
        })
        : base.value));

    function reasonOf(rejection: KoreCalendarRejection | string): string {
        if (typeof rejection === 'string') return rejection || text('persist_failed');
        if (rejection.code === 'overlap') return rejection.title ? text('overlap_rejected', { title: rejection.title }) : text('overlap_rejected_hidden');
        if (rejection.code === 'outside_hours') {
            return rejection.resource ? text('outside_business_hours_resource', { resource: rejection.resource }) : text('outside_business_hours');
        }
        return text(REASONS[rejection.code] ?? 'persist_failed');
    }

    function refuse(title: keyof KoreCalendarMessages, rejection: KoreCalendarRejection | string): void {
        const reason = reasonOf(rejection);
        // El aviso ya lo lee un lector de pantalla.
        toast.error(text(title), { description: reason, key: 'kore-calendar-rejected' });
    }

    const when = (at: Marker, allDay: boolean): string =>
        context.formatter.format(at, 'dayLong') + (allDay ? '' : `, ${context.formatter.time(at)}`);

    /** «Reunión» movido al lunes, 12 de octubre, 9:00. */
    function describe(type: 'move' | 'resize', { event: { title }, start }: CalendarItem, to: Placement): string {
        if (type === 'move') return text('event_moved', { title, date: when(to.start, to.allDay) });
        if (to.start !== start) return text('event_resized_start', { title, date: when(to.start, to.allDay) });
        // Uno de día completo acaba el día antes de su final, que no entra.
        return text('event_resized', { title, date: when(to.allDay ? addDays(to.end, -1) : to.end, to.allDay) });
    }

    function changeOf(type: KoreCalendarChange['type'], { event }: CalendarItem, to: Placement, request: KoreCalendarRequest): KoreCalendarChange {
        return {
            type,
            event,
            start: write(to.start, to.allDay),
            end: write(to.end, to.allDay),
            allDay: to.allDay,
            resourceIds: to.resourceIds.map((id) => event.resourceIds?.find((own) => String(own) === id) ?? settings.resourceId(id)),
            request,
        };
    }

    /** El evento con sus fechas nuevas, escrito como estaba. */
    function rewritten(item: CalendarItem, change: KoreCalendarChange): KoreCalendarEvent {
        const { event } = item;
        const keepsEnd = !event.end && change.allDay === item.allDay && change.type === 'move';
        return {
            ...event,
            start: change.start,
            ...(!keepsEnd && { end: change.end }),
            ...(event.allDay !== undefined && { allDay: change.allDay }),
            ...((event.resourceIds || change.resourceIds.length) && { resourceIds: change.resourceIds }),
        };
    }

    // De uno en uno y en orden: dos visitas a la vez se cancelarían.
    let queue: Promise<unknown> = Promise.resolve();

    async function save(item: CalendarItem, change: KoreCalendarChange, to: Placement): Promise<boolean> {
        patch(item.key, to);
        const turn = queue;
        let finish = (): void => {};
        queue = new Promise<void>((resolve) => (finish = resolve));
        try {
            await turn;
            await settings.action()?.(change);
            settings.onEvents((events) => {
                const current = base.value.find(({ key }) => key === item.key)?.event;
                return events.map((event) => (event === current ? rewritten({ ...item, event }, change) : event));
            });
            settings.onChange(change);
            return true;
        } catch (error) {
            const titles = { move: 'move_rejected', resize: 'resize_rejected', undo: 'undo_failed' } as const;
            refuse(titles[change.type], readRejection(error));
            settings.onError(error, change);
            return false;
        } finally {
            // Los eventos nuevos y el final de la espera se pintan a la vez.
            if (settings.action()) await nextTick();
            patch(item.key, null);
            finish();
        }
    }

    function offerUndo(before: CalendarItem, message: string): void {
        // Un cambio en una serie puede haber tocado varias filas.
        if (!settings.isUndoable() || before.event.recurring) return;
        const back: Placement = { start: before.start, end: before.end, allDay: before.allDay, resourceIds: before.resourceIds };
        async function undo(): Promise<void> {
            const item = base.value.find(({ event }) => String(event.id) === String(before.event.id));
            if (!item) return refuse('undo_failed', { code: 'not_found' });
            // El horario no se mira: ya estaba ahí.
            const rejected = checkPlacement(back, item, board.value, false);
            if (rejected) return refuse('undo_failed', rejected);
            const change = { ...changeOf('undo', item, back, { action: 'undo' }), event: item.event };
            if (await save(item, change, back)) settings.announce(text('undo_done'));
        }
        toast.info(message, { key: 'kore-calendar-undo', action: { label: text('undo'), onClick: undo } });
    }

    /** Lo que se ha soltado. Dice si se ha guardado. */
    async function commit(item: CalendarItem, request: GestureRequest): Promise<boolean> {
        const type = request.action;
        const decision = decide(item, request, board.value);
        if ('unchanged' in decision) return false;
        if ('rejected' in decision) {
            refuse(type === 'move' ? 'move_rejected' : 'resize_rejected', decision.rejected);
            return false;
        }
        const { placement } = decision;
        const sent: KoreCalendarRequest = request.action === 'move'
            ? { ...request, start: formatMarker(request.start) }
            : { ...request, edge: formatMarker(request.edge) };
        if (item.event.recurring) {
            // Se ve donde quedaría mientras se elige.
            patch(item.key, placement);
            const scope = await settings.askScope(item, type);
            if (!scope) {
                patch(item.key, null);
                settings.announce(text('kbd_cancelled'));
                return false;
            }
            Object.assign(sent, { scope });
        }
        const message = describe(type, item, placement);
        if (!await save(item, changeOf(type, item, placement, sent), placement)) return false;
        if (settings.isUndoable() && !item.event.recurring) offerUndo(item, message);
        else settings.announce(message);
        return true;
    }

    return { items, commit, isSaving: (key: string) => patches.value.has(key), reasonOf, refuse, describe, write };
}
