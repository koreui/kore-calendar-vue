/** Guardar un cambio: se ve ya en su sitio, se manda de uno en uno y, si no se puede, vuelve. */
import { useToast, type KoreErrorBag } from '@kore-ui/vue';
import { computed, nextTick, onBeforeUnmount, shallowRef, type ComputedRef } from 'vue';
import type { CalendarContext } from '../composables/calendar-context';
import type { CalendarItem, KoreCalendarEvent } from '../data/events';
import { addDays, formatDate, formatMarker, type Marker } from '../time/marker';
import type { KoreCalendarMessages } from '../locale/es';
import { canEdit, checkPlacement, decide, decideDraft, type Board, type Draft, type GestureRequest, type KoreCalendarRejection, type Placement } from './rules';

export type KoreCalendarScope = 'this' | 'following' | 'all';

export type KoreCalendarRepeat = 'day' | 'weekday' | 'week' | 'month' | 'year';

/** Lo que se escribe en el formulario. */
export interface KoreCalendarDraft {
    title: string;
    start: string;
    /** Exclusivo. `null`: no lo dice. */
    end: string | null;
    allDay: boolean;
    resourceId: string | null;
    color: string | null;
    /** Con `form.repeat`. */
    repeat?: { every: KoreCalendarRepeat; until: string | null };
    /** Lo que añade el slot `form`. */
    meta?: unknown;
}

/** Lo que lee `Request` en Rust. */
export type KoreCalendarRequest =
    | { action: 'move'; key: string; start: string; allDay: boolean; resourceId: string | null; fromResourceId: string | null; scope?: KoreCalendarScope }
    | { action: 'resize'; key: string; edge: string; fromStart: boolean; scope?: KoreCalendarScope }
    | ({ action: 'create' } & KoreCalendarDraft)
    | ({ action: 'edit'; key: string; scope?: KoreCalendarScope } & KoreCalendarDraft)
    | { action: 'delete'; key: string; scope?: KoreCalendarScope }
    /** El id del evento: lo último que guardó el servidor puede ser de otro. */
    | { action: 'undo'; id: string };

export interface KoreCalendarChange<Meta = unknown> {
    type: 'move' | 'resize' | 'undo' | 'create' | 'edit' | 'delete';
    /** Como estaba. Al crear, el nuevo, con el id vacío. */
    event: KoreCalendarEvent<Meta>;
    /** Dónde queda: `2026-10-12 09:00`, o `2026-10-12` si es de día completo. */
    start: string;
    end: string;
    allDay: boolean;
    resourceIds: (string | number)[];
    title: string;
    color: string | null;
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

/** Qué ha dicho el servidor: el motivo, y los errores de cada campo si los hay. */
export interface FormFailure {
    reason: string;
    errors: KoreErrorBag;
}

/** Se ha cortado a medias y no se sabe si llegó: ni se da por guardado ni se dice que ha fallado. */
const isAborted = (error: unknown): boolean => (error as { name?: unknown } | null | undefined)?.name === 'AbortError';

const isSameEvent = (a: KoreCalendarEvent, b: KoreCalendarEvent): boolean =>
    a === b || ((['title', 'start', 'end', 'allDay', 'color'] as const).every((key) => a[key] === b[key]) && String(a.resourceIds ?? '') === String(b.resourceIds ?? ''));

const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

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
    askScope: (item: CalendarItem, type: 'move' | 'resize' | 'edit' | 'delete') => Promise<KoreCalendarScope | null>;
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
            title: event.title,
            color: event.color ?? null,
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
            ...(!keepsEnd && { end: change.end, hasEnd: undefined }),
            ...(event.allDay !== undefined && { allDay: change.allDay }),
            ...((event.resourceIds || change.resourceIds.length) && { resourceIds: change.resourceIds }),
        };
    }

    // De uno en uno y en orden: dos visitas a la vez se cancelarían.
    let queue: Promise<unknown> = Promise.resolve();

    /** Cuántos cambios se han pedido. */
    let count = 0;
    /** El aviso de «Deshacer» que está a la vista. */
    let undoToast: number | undefined;
    const withdrawUndo = (): void => {
        if (undoToast !== undefined) toast.dismiss(undoToast);
        undoToast = undefined;
    };
    onBeforeUnmount(withdrawUndo);

    async function send(change: KoreCalendarChange): Promise<unknown> {
        count++;
        // Solo se deshace lo último. El suyo se quita solo al acabar.
        if (change.type !== 'undo') withdrawUndo();
        const turn = queue;
        let finish = (): void => {};
        queue = new Promise<void>((resolve) => (finish = resolve));
        try {
            await turn;
            const result = await settings.action()?.(change);
            // Lo que `action` haya escrito en la lista llega al repintarse el padre.
            if (settings.action()) await nextTick();
            return result;
        } finally {
            finish();
        }
    }

    /** Cambia el evento en la lista del padre, si `action` no ha escrito ya en ella lo que dijo el servidor. */
    function replaceIn(item: CalendarItem, write: (event: KoreCalendarEvent) => KoreCalendarEvent): void {
        const current = base.value.find(({ key }) => key === item.key)?.event;
        if (!current || !isSameEvent(current, item.event)) return;
        settings.onEvents((events) => events.map((event) => (event === current ? write(event) : event)));
    }

    async function save(type: 'move' | 'resize' | 'undo', item: CalendarItem, change: KoreCalendarChange, to: Placement): Promise<boolean> {
        patch(item.key, to);
        try {
            await send(change);
            replaceIn(item, (event) => rewritten({ ...item, event }, change));
            settings.onChange(change);
            return true;
        } catch (error) {
            if (isAborted(error)) return false;
            const titles = { move: 'move_rejected', resize: 'resize_rejected', undo: 'undo_failed' } as const;
            refuse(titles[type], readRejection(error));
            settings.onError(error, change);
            return false;
        } finally {
            // Los eventos nuevos y el final de la espera se pintan a la vez.
            if (settings.action()) await nextTick();
            patch(item.key, null);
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
            const change = { ...changeOf('undo', item, back, { action: 'undo', id: String(item.event.id) }), event: item.event };
            if (await save('undo', item, change, back)) settings.announce(text('undo_done'));
        }
        undoToast = toast.info(message, { key: 'kore-calendar-undo', action: { label: text('undo'), onClick: undo } });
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
        const saving = save(type, item, changeOf(type, item, placement, sent), placement);
        const turn = count;
        if (!await saving) return false;
        // Si ya hay otro cambio en camino, este no será el último.
        if (settings.isUndoable() && !item.event.recurring && turn === count) offerUndo(item, message);
        else settings.announce(message);
        return true;
    }

    /** El motivo, y cada error en su campo. El de una regla del calendario no es de ninguno. */
    function failure(error: unknown): FormFailure {
        const rejection = readRejection(error);
        const errors = typeof rejection === 'string' && error && typeof error === 'object' && 'errors' in error ? (error.errors as KoreErrorBag) : {};
        return { reason: reasonOf(rejection), errors };
    }

    async function persist(change: KoreCalendarChange, replace: (result: unknown) => void, done: 'event_created' | 'event_updated' | 'event_deleted'): Promise<FormFailure | 'saved'> {
        try {
            const result = await send(change);
            replace(result);
            settings.onChange(change);
        } catch (error) {
            settings.onError(error, change);
            return failure(error);
        }
        toast.success(text(done, { title: change.title }), { key: 'kore-calendar-saved' });
        // Que se vea ya guardado antes de cerrar el formulario.
        await nextTick();
        return 'saved';
    }

    /** Guarda el formulario. `null` si no se elige a qué alcanza: sigue abierto. */
    async function submit(item: CalendarItem | null, draft: Draft, extra: Pick<KoreCalendarDraft, 'repeat' | 'meta'>): Promise<FormFailure | 'saved' | null> {
        const decision = decideDraft(item, draft, board.value);
        const refused = (rejection: KoreCalendarRejection): FormFailure => ({ reason: reasonOf(rejection), errors: {} });
        if ('rejected' in decision) return refused(decision.rejected);
        const isSame = 'unchanged' in decision;
        if (item && isSame && !extra.repeat && JSON.stringify(extra.meta) === JSON.stringify(extra.meta && (item.event.meta ?? {}))) return 'saved';
        if (item && !canEdit(item, board.value.rules)) return refused({ code: 'not_editable' });

        const to: Placement = isSame ? item! : decision.placement;
        const title = draft.title.trim();
        const { color, allDay, resourceId } = draft;
        const fields: KoreCalendarDraft = {
            title,
            start: write(draft.start, allDay),
            end: draft.end === null ? null : write(draft.end, allDay),
            allDay,
            resourceId,
            color,
            ...extra,
        };
        let request: KoreCalendarRequest = { action: 'create', ...fields };
        if (item) {
            const scope = item.event.recurring ? await settings.askScope(item, 'edit') : undefined;
            if (scope === null) return null;
            request = { action: 'edit', key: item.key, ...fields, ...(scope && { scope }) };
        }
        const was: KoreCalendarEvent = item?.event ?? { id: '', title, start: fields.start, end: fields.end, allDay, color, ...(extra.meta !== undefined && { meta: extra.meta }) };
        const change: KoreCalendarChange = { ...changeOf(item ? 'edit' : 'create', { ...(item ?? to), event: was } as CalendarItem, to, request), title, color };
        if (!item) {
            const created = { ...was, resourceIds: change.resourceIds };
            change.event = created;
            return persist(change, (result) => {
                const saved = result && typeof result === 'object' && 'id' in result ? (result as KoreCalendarEvent) : null;
                // Con `action`, solo si devuelve el evento: si no, ya lo traerá quien pide la lista.
                if (settings.action() && !saved) return;
                const added = { ...created, id: newId(), ...saved };
                if (!base.value.some(({ event }) => String(event.id) === String(added.id))) settings.onEvents((events) => [...events, added]);
            }, 'event_created');
        }
        return persist(change, () => replaceIn(item, (event) => ({
            ...(isSame ? event : rewritten({ ...item, event }, change)),
            ...(draft.end === null && { end: null, hasEnd: undefined }),
            title,
            color,
            ...(extra.meta !== undefined && { meta: extra.meta }),
        })), 'event_updated');
    }

    /** Elimina, ya confirmado. */
    async function remove(item: CalendarItem): Promise<FormFailure | 'saved' | null> {
        if (!canEdit(item, board.value.rules)) return { reason: reasonOf({ code: 'not_editable' }), errors: {} };
        const scope = item.event.recurring ? await settings.askScope(item, 'delete') : undefined;
        if (scope === null) return null;
        const change = changeOf('delete', item, item, { action: 'delete', key: item.key, ...(scope && { scope }) });
        const family = String(item.event.seriesId ?? item.event.id);
        const gone = new Set(base.value.filter(({ key, start, event }) => key === item.key
            || (scope && scope !== 'this' && String(event.seriesId ?? event.id) === family && (scope === 'all' || start >= item.start))).map(({ key }) => key));
        return persist(change, () => {
            // Mientras se guardaba puede haber llegado otra lista.
            const out = new Set(base.value.filter(({ key }) => gone.has(key)).map(({ event }) => event));
            if (out.size) settings.onEvents((events) => events.filter((event) => !out.has(event)));
        }, 'event_deleted');
    }

    return { items, commit, submit, remove, isSaving: (key: string) => patches.value.has(key), reasonOf, refuse, describe, write };
}
