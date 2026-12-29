/**
 * Qué se puede hacer y dónde acaba lo que se mueve. Son las mismas reglas que `change.rs` en el
 * crate, y pasan los mismos casos. Con servidor solo adelantan la respuesta: decide él.
 */
import type { CalendarItem } from '../data/events';
import type { ResourceNode } from '../data/resources';
import { openIntervals, opensOn, type HoursBlock } from '../time/hours';
import { addDays, DAY, MINUTE, parseMarker, secondsOfDay, startOfDay, type Marker } from '../time/marker';
import { eachDay, intersects, type DateRange } from '../time/range';

/** De fábrica, nada: el calendario es de solo lectura. */
export interface KoreCalendarRules {
    /** Mover, cambiar la duración, editar y eliminar. Cada evento puede decir otra cosa con `canMove`, `canResize` y `canEdit`. */
    editable?: boolean;
    /** Elegir un hueco: emite `select`, y con `form` abre el formulario. */
    creatable?: boolean;
    /** Pasar un evento de un recurso a otro. */
    resourceEditable?: boolean;
    /** A qué se ajusta lo que se arrastra. `slotMinutes` si no se dice. */
    snapMinutes?: number | null;
    /** Desde dónde se cuentan esos pasos, en minutos desde medianoche. `slotMinTime` si no se dice. En Rust, `Rules::slot_min`. */
    snapOffsetMinutes?: number | null;
    /** Al pasar de día completo a con hora, y al revés, conservar lo que duraba. */
    keepDuration?: boolean;
    /** Que un evento caiga encima de otro. */
    overlap?: boolean;
    /** Crear algo encima de otro evento. */
    createOverlap?: boolean;
    /** No se puede llevar nada antes de aquí, ni que acabe después de `validUntil`. */
    validFrom?: string | null;
    validUntil?: string | null;
    /** Solo dentro del horario, el del recurso si tiene uno. */
    withinHours?: boolean;
    createWithinHours?: boolean;
}

export type KoreCalendarRejection =
    | { code: 'not_editable' | 'resource_locked' | 'out_of_range' | 'not_found' | 'resource_not_found' | 'invalid_duration' | 'invalid' | 'fixed_rule' }
    /** El nombre del recurso, si el horario es el suyo. */
    | { code: 'outside_hours'; resource: string | null }
    /** Sin título si el otro no se pinta. */
    | { code: 'overlap'; title: string | null };

export interface Placement extends DateRange {
    allDay: boolean;
    resourceIds: string[];
}

export type Decision = { unchanged: true } | { rejected: KoreCalendarRejection } | { placement: Placement };

/** Lo que hay que saber para decidir. */
export interface Board {
    items: readonly CalendarItem[];
    rules: ResolvedRules;
    hours: readonly HoursBlock[];
    resources: ReadonlyMap<string, ResourceNode>;
}

export interface ResolvedRules {
    editable: boolean;
    creatable: boolean;
    resourceEditable: boolean;
    /** En segundos. */
    snap: number;
    /** Los pasos cuentan desde ahí. */
    slotMin: number;
    keepDuration: boolean;
    overlap: boolean;
    createOverlap: boolean;
    validFrom: Marker | null;
    validUntil: Marker | null;
    withinHours: boolean;
    createWithinHours: boolean;
    timedSeconds: number;
    allDayDays: number;
}

function limit(name: string, value: string | null | undefined): Marker | null {
    const at = value ? parseMarker(value) : null;
    if (value && at === null) throw new Error(`[kore-calendar] No entiendo \`rules.${name}\`, «${value}». Se espera 2026-10-12 o 2026-10-12 09:00.`);
    return at;
}

export function resolveRules(rules: KoreCalendarRules, base: { slotMinutes: number; slotMin: number; timedSeconds: number; allDayDays: number }): ResolvedRules {
    return {
        editable: rules.editable ?? false,
        creatable: rules.creatable ?? false,
        resourceEditable: rules.resourceEditable ?? true,
        snap: Math.max(1, Math.round((rules.snapMinutes ?? base.slotMinutes) * MINUTE)),
        slotMin: rules.snapOffsetMinutes == null ? base.slotMin : Math.round(rules.snapOffsetMinutes * MINUTE),
        keepDuration: rules.keepDuration ?? false,
        overlap: rules.overlap ?? true,
        createOverlap: rules.createOverlap ?? true,
        validFrom: limit('validFrom', rules.validFrom),
        validUntil: limit('validUntil', rules.validUntil),
        withinHours: rules.withinHours ?? false,
        createWithinHours: rules.createWithinHours ?? false,
        timedSeconds: base.timedSeconds,
        allDayDays: base.allDayDays,
    };
}

export const canEdit = ({ event }: CalendarItem, rules: ResolvedRules): boolean => event.canEdit ?? rules.editable;
export const canMove = ({ event }: CalendarItem, rules: ResolvedRules): boolean => event.canMove ?? rules.editable;
export const canResize = ({ event }: CalendarItem, rules: ResolvedRules): boolean => event.canResize ?? rules.editable;

function onGrid(at: Marker, { snap, slotMin }: ResolvedRules, nudge: number): Marker {
    const relative = secondsOfDay(at) - slotMin + nudge;
    return startOfDay(at) + slotMin + Math.floor(relative / snap) * snap;
}
/** Al paso más cercano. Los empates, hacia delante. */
const snapped = (at: Marker, rules: ResolvedRules): Marker => onGrid(at, rules, Math.floor(rules.snap / 2));
/** Correr un borde `seconds`. Si no caía en la rejilla, la primera línea ya es un paso. */
export function stepFrom(at: Marker, seconds: number, rules: ResolvedRules): Marker {
    if (seconds % DAY === 0) return at + seconds;
    return onGrid(at, rules, seconds < 0 ? rules.snap - 1 : 0) + seconds;
}
const isWholeDays = (from: Marker, to: Marker): boolean => secondsOfDay(from) === secondsOfDay(to);

/** Los recursos tras soltarlo en `to`. `null` si está en varios y no se sabe cuál cambia. */
function resourcesAfterDrop(current: readonly string[], to: string, from: string | null): string[] | null {
    if (from === null) {
        if (current.length < 2) return [to];
        return current.includes(to) ? [...current] : null;
    }
    return current.includes(from) ? [...new Set(current.map((id) => (id === from ? to : id)))] : null;
}

function movedTo(item: CalendarItem, to: Marker, allDay: boolean, rules: ResolvedRules): DateRange {
    const seconds = item.end - item.start;
    if (allDay) {
        const start = startOfDay(to);
        const days = item.allDay ? seconds / DAY : rules.keepDuration ? Math.max(1, Math.floor(seconds / DAY)) : rules.allDayDays;
        return { start, end: addDays(start, days) };
    }
    if (item.allDay) {
        const start = snapped(to, rules);
        return { start, end: start + (rules.keepDuration ? seconds : rules.timedSeconds) };
    }
    // Soltarlo en la casilla donde estaba no lo mueve, aunque su minuto no esté en la rejilla.
    if (onGrid(to, rules, 0) === onGrid(item.start, rules, 0)) return { start: item.start, end: item.end };
    // Llevado a otro día entero conserva su minuto: en el mes no se elige la hora.
    const start = isWholeDays(item.start, to) ? to : snapped(to, rules);
    return { start, end: start + seconds };
}

function resizedTo(item: CalendarItem, to: Marker, fromStart: boolean, rules: ResolvedRules): DateRange | null {
    const was = fromStart ? item.start : item.end;
    let edge = to;
    if (item.allDay) edge = startOfDay(to);
    else if (!isWholeDays(was, to)) edge = snapped(to, rules);
    const range = fromStart ? { start: edge, end: item.end } : { start: item.start, end: edge };
    return range.end > range.start ? range : null;
}

const occupies = ({ display }: CalendarItem): boolean => display !== 'background' && display !== 'none';
const familyOf = ({ event }: CalendarItem): string => String(event.seriesId ?? event.id);
const isRelated = (a: CalendarItem, b: CalendarItem): boolean =>
    familyOf(a) === familyOf(b) || (a.event.groupId != null && String(a.event.groupId) === String(b.event.groupId));
/** Los que no tienen recurso comparten uno: el de «sin asignar». */
const sharesLane = (a: readonly string[], b: readonly string[]): boolean =>
    a.length && b.length ? a.some((id) => b.includes(id)) : a.length === b.length;
const isSameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id) => b.includes(id));

/** Rango, horario y solapes. `item` es el que se mueve, o `null` si es nuevo. */
export function checkPlacement(to: Placement, item: CalendarItem | null, { items, rules, hours, resources }: Board, withHours = true): KoreCalendarRejection | null {
    if ((rules.validFrom !== null && to.start < rules.validFrom) || (rules.validUntil !== null && to.end > rules.validUntil)) return { code: 'out_of_range' };

    if (withHours && (item ? rules.withinHours : rules.createWithinHours)) {
        const fits = (own: readonly HoursBlock[]): boolean => {
            if (!own.length) return true;
            if (to.allDay) return eachDay(to).every((day) => opensOn(own, day));
            const [open, ...rest] = openIntervals(own, to);
            return !rest.length && open?.start === to.start && open.end === to.end;
        };
        if (!to.resourceIds.length && !fits(hours)) return { code: 'outside_hours', resource: null };
        for (const id of to.resourceIds) {
            const node = resources.get(id);
            if (!fits(node?.hours ?? hours)) return { code: 'outside_hours', resource: node?.resource.title ?? null };
        }
    }

    // Un fondo tapa sin ocupar: solo le importa quien no admite nada encima.
    const isExclusive = item?.event.overlap === false;
    const blocks = item ? (!rules.overlap && occupies(item)) || isExclusive : !rules.createOverlap;
    const other = items.find((one) =>
        (!item || !isRelated(item, one))
        && ((blocks && occupies(one)) || one.event.overlap === false)
        && sharesLane(to.resourceIds, one.resourceIds)
        && intersects(to, one));
    return other ? { code: 'overlap', title: occupies(other) ? other.event.title : null } : null;
}

export type GestureRequest =
    | { action: 'move'; key: string; start: Marker; allDay: boolean; resourceId: string | null; fromResourceId: string | null }
    | { action: 'resize'; key: string; edge: Marker; fromStart: boolean };

/** Lo que haría el servidor con ese gesto. */
export function decide(item: CalendarItem, request: GestureRequest, board: Board): Decision {
    const { rules } = board;
    let placement: Placement;
    if (request.action === 'move') {
        let resourceIds: string[] | null = item.resourceIds;
        if (request.resourceId !== null) {
            if (!board.resources.has(request.resourceId)) return { rejected: { code: 'resource_not_found' } };
            resourceIds = resourcesAfterDrop(item.resourceIds, request.resourceId, request.fromResourceId);
            if (!resourceIds) return { rejected: { code: 'invalid' } };
        }
        placement = { ...movedTo(item, request.start, request.allDay, rules), allDay: request.allDay, resourceIds };
    } else {
        const range = resizedTo(item, request.edge, request.fromStart, rules);
        if (!range) return { rejected: { code: 'invalid_duration' } };
        placement = { ...range, allDay: item.allDay, resourceIds: item.resourceIds };
    }

    const hasResource = !isSameSet(placement.resourceIds, item.resourceIds);
    if (placement.start === item.start && placement.end === item.end && placement.allDay === item.allDay && !hasResource) return { unchanged: true };
    if (!(request.action === 'move' ? canMove : canResize)(item, rules)) return { rejected: { code: 'not_editable' } };
    if (hasResource && !(canMove(item, rules) && rules.resourceEditable)) return { rejected: { code: 'resource_locked' } };
    const rejected = checkPlacement(placement, item, board);
    return rejected ? { rejected } : { placement };
}

/** Lo que se escribe en el formulario. */
export interface Draft {
    title: string;
    start: Marker;
    end: Marker | null;
    allDay: boolean;
    /** El formulario solo enseña uno. */
    resourceId: string | null;
    color: string | null;
}

export const TITLE_MAX = 255;

/** Lo que haría el servidor con ese formulario. `item` es el que se edita, o `null` si es nuevo. */
export function decideDraft(item: CalendarItem | null, draft: Draft, board: Board): Decision {
    const { rules } = board;
    const { allDay, resourceId } = draft;
    const current = item?.resourceIds ?? [];
    let resourceIds: string[] = [];
    // Si no se ha tocado, los demás recursos siguen ahí.
    if (resourceId && current[0] === resourceId) resourceIds = [...current];
    else if (resourceId && !board.resources.has(resourceId)) return { rejected: { code: 'resource_not_found' } };
    else if (resourceId) resourceIds = [resourceId];

    const title = draft.title.trim();
    if (!title || [...title].length > TITLE_MAX) return { rejected: { code: 'invalid' } };

    const day = (at: Marker): Marker => (allDay ? startOfDay(at) : at);
    const start = day(draft.start);
    const last = draft.end === null ? null : day(draft.end);
    if (last !== null && (allDay ? last <= start : last < start)) return { rejected: { code: 'invalid_duration' } };
    let end = last ?? start;
    if (end === start) end = allDay ? addDays(start, rules.allDayDays) : start + rules.timedSeconds;
    const placement: Placement = { start, end, allDay, resourceIds };

    const hasTime = !item || start !== item.start || end !== item.end || allDay !== item.allDay;
    const hasResource = !isSameSet(resourceIds, current);
    if (item) {
        const isSame = !hasTime && !hasResource && (last !== null) === item.hasEnd && title === item.event.title && (draft.color || null) === (item.event.color || null);
        if (isSame) return { unchanged: true };
        const moves = hasResource || start !== item.start || allDay !== item.allDay;
        const resizes = end - start !== item.end - item.start || allDay !== item.allDay;
        if (!canEdit(item, rules) || (moves && !canMove(item, rules)) || (resizes && !canResize(item, rules))) return { rejected: { code: 'not_editable' } };
        if (!hasTime && !hasResource) return { placement };
        if (hasResource && !rules.resourceEditable) return { rejected: { code: 'resource_locked' } };
    } else if (!rules.creatable) {
        return { rejected: { code: 'not_editable' } };
    }
    const rejected = checkPlacement(placement, item, board);
    return rejected ? { rejected } : { placement };
}
