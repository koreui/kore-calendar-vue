/**
 * Arrastrar, estirar y elegir un hueco, con ratón, dedo o teclado.
 *
 * Mientras dura no se mueve ningún evento: cada carril pinta su trozo de `preview`. Los datos
 * cambian al soltar.
 */
import { computed, nextTick, onBeforeUnmount, onDeactivated, onMounted, shallowRef, watch, type Ref } from 'vue';
import { isRtl } from '../composables/roving-cells';
import type { CalendarItem } from '../data/events';
import { addDays, DAY, startOfDay, weekdayOf, type Marker } from '../time/marker';
import { scrollAtEdge } from './edge-scroll';
import { dragTo, hitIn, isDayLane, leastOf, readLane, selectBetween, stretchTo, type Hit, type Lane, type Preview } from './lanes';
import { canMove, canResize, checkPlacement, decide, stepFrom, type Board, type Decision, type GestureRequest, type KoreCalendarRejection } from './rules';

/** Con el dedo hay que mantener pulsado: deslizar desplaza la página. */
const HOLD = 450;
/** Lo que hay que moverse para que sea un arrastre, y no un clic. */
const SLOP = 4;
/** Cuánto se puede salir del calendario sin que cuente como fuera. */
const EDGE = 24;

export interface GestureSettings {
    root: Readonly<Ref<HTMLElement | null>>;
    board: () => Board;
    /** Los eventos por su clave, como se ven. */
    find: (key: string) => CalendarItem | undefined;
    isSaving: (key: string) => boolean;
    hiddenDays: () => readonly number[];
    /** Lo que se crea con un solo clic. */
    timedSeconds: () => number;
    /** Los recursos en el orden en que se ven, en un cronograma. */
    rows: () => readonly (string | null)[];
    /** Los días y recursos en columnas, en las vistas por horas. */
    columns: () => readonly { date: Marker; resource: string | null }[];
    commit: (item: CalendarItem, request: GestureRequest) => Promise<boolean>;
    /** `short`: un solo paso, por si lo que se crea con un clic no cabe entero. */
    select: (preview: Preview, short?: Preview) => void;
    /** Lo que se dice en cada paso del teclado. */
    say: (item: CalendarItem, state: 'grabbed' | 'moving' | 'resizing', preview: Preview, decision: Decision | null) => void;
    sayCancelled: () => void;
}

interface Drag {
    type: 'move' | 'resize' | 'select';
    pointer: number;
    key: string | null;
    fromStart: boolean;
    from: Hit;
    to: Hit;
    startX: number;
    startY: number;
    x: number;
    y: number;
    /** Por dónde ha pasado el puntero: en un borde, solo se desplaza hacia donde se ha movido. */
    low: { x: number; y: number };
    high: { x: number; y: number };
    isTouch: boolean;
    hold: ReturnType<typeof setTimeout> | undefined;
    isActive: boolean;
    /** Fuera del calendario: si se suelta ahí, no se mueve. */
    isOut: boolean;
    frame: number;
}

interface Grab {
    key: string;
    lane: Lane;
    /** Dónde lo llevan las flechas, sin ajustar. */
    start: Marker;
    end: Marker;
    resource: string | null;
    isResize: boolean;
}

export function useCalendarGestures(settings: GestureSettings) {
    const preview = shallowRef<Preview | null>(null);
    const rejection = shallowRef<KoreCalendarRejection | null>(null);
    /** El que se está moviendo. */
    const heldKey = shallowRef<string | null>(null);
    /** De dónde se cogió: su fila no se puede quitar de la página mientras dure. */
    const heldLane = shallowRef<Lane | null>(null);
    let drag: Drag | null = null;
    let grab: Grab | null = null;
    let suppressClick = false;
    /** Había algo abierto encima al empezar a pulsar. Firefox lo esconde antes de que llegue `onPointerdown`. */
    let wasCovered = false;

    const itemOf = (key: string | null): CalendarItem | undefined => (key === null ? undefined : settings.find(key));

    function show(item: CalendarItem, decision: Decision, resource: string | null, wanted: Preview): void {
        rejection.value = 'rejected' in decision ? decision.rejected : null;
        if ('placement' in decision) preview.value = { ...decision.placement, resource };
        else if ('unchanged' in decision) preview.value = { start: item.start, end: item.end, allDay: item.allDay, resource };
        else preview.value = wanted;
    }

    // ── Puntero ────────────────────────────────────────────────────

    function hitAt(x: number, y: number): Hit | null {
        const root = settings.root.value!;
        for (const el of document.elementsFromPoint(x, y)) {
            if (!(el instanceof HTMLElement) || !root.contains(el)) continue;
            if (el.dataset.koreLane) return hitIn(readLane(el), el.getBoundingClientRect(), x, y, isRtl(el));
            // Lo que hay detrás de la cabecera o de la columna fijas no se está señalando.
            if ('koreHead' in el.dataset || 'koreGutter' in el.dataset) return null;
        }
        return null;
    }

    /** Sin poder cambiarlo de recurso, o en la fila «sin asignar», sigue en el suyo. */
    const resourceFor = (item: CalendarItem, from: string | null, to: string | null): string | null =>
        (to !== null && settings.board().rules.resourceEditable ? to : from ?? (item.resourceIds.length ? to : null));

    function requestOf({ type, from, to, fromStart }: Drag, item: CalendarItem): GestureRequest {
        if (type === 'resize') return { action: 'resize', key: item.key, edge: stretchTo(item, from, to, fromStart, settings.board().rules), fromStart };
        const { start, allDay } = dragTo(item, from, to);
        const resource = resourceFor(item, from.lane.resource, to.lane.resource);
        return { action: 'move', key: item.key, start, allDay, resourceId: resource, fromResourceId: resource === null ? null : from.lane.resource };
    }

    function isOutside(x: number, y: number): boolean {
        const box = settings.root.value?.querySelector('.kore-calendar-scroll, .kore-calendar-month')?.getBoundingClientRect();
        // Con un margen: cerca del borde se está desplazando la rejilla.
        return Boolean(box?.width) && (x < box!.left - EDGE || x > box!.right + EDGE || y < box!.top - EDGE || y > box!.bottom + EDGE);
    }

    function update(): void {
        if (!drag?.isActive) return;
        drag.isOut = drag.type === 'move' && isOutside(drag.x, drag.y);
        if (drag.isOut) {
            preview.value = rejection.value = null;
            return;
        }
        const hit = hitAt(drag.x, drag.y);
        if (hit && (drag.type !== 'select' || hit.lane.kind === drag.from.lane.kind)) drag.to = hit;
        if (drag.type === 'select') {
            const wanted = selectBetween(drag.from, drag.to);
            preview.value = wanted;
            rejection.value = checkPlacement({ ...wanted, resourceIds: wanted.resource ? [wanted.resource] : [] }, null, settings.board());
            return;
        }
        const item = itemOf(drag.key);
        if (!item) return stop(false);
        const request = requestOf(drag, item);
        const { resource } = drag.from.lane;
        const wanted = request.action === 'move'
            ? { start: request.start, end: request.start + (request.allDay === item.allDay ? item.end - item.start : request.allDay ? DAY : settings.timedSeconds()), allDay: request.allDay, resource: request.resourceId ?? resource }
            : { start: drag.fromStart ? request.edge : item.start, end: drag.fromStart ? item.end : request.edge, allDay: item.allDay, resource };
        show(item, decide(item, request, settings.board()), wanted.resource, wanted);
    }

    function loop(): void {
        if (!drag) return;
        const isStretch = drag.type === 'resize';
        const isTimeline = drag.from.lane.kind === 'timeline';
        // Por el carril de todo el día se pasa sin que la rejilla se mueva.
        const y = drag.to.lane.kind !== 'allday' && !(isStretch && isTimeline);
        const { low, high } = drag;
        const allows = (axis: 'x' | 'y', way: number): boolean =>
            (axis === 'x' || y) && (way < 0 ? high[axis] - drag![axis] : drag![axis] - low[axis]) > SLOP;
        // Ya está fuera: soltar ahí cancela, y la rejilla no tiene adónde ir.
        if (!drag.isOut && scrollAtEdge(settings.root.value!.querySelector('.kore-calendar-scroll') ?? settings.root.value!, drag.x, drag.y, allows)) update();
        drag.frame = requestAnimationFrame(loop);
    }

    function begin(): void {
        if (!drag) return;
        clearTimeout(drag.hold);
        drag.hold = undefined;
        drag.isActive = true;
        heldKey.value = drag.key;
        heldLane.value = drag.from.lane;
        // Con la captura, un iframe que haya en medio no se queda los movimientos.
        settings.root.value?.setPointerCapture?.(drag.pointer);
        getSelection()?.removeAllRanges();
        document.body.style.userSelect = document.body.style.webkitUserSelect = 'none';
        document.documentElement.style.cursor = drag.type === 'move' ? 'grabbing' : '';
        if (drag.isTouch) navigator.vibrate?.(10);
        drag.frame = requestAnimationFrame(loop);
        update();
    }

    /** El borde del evento queda fuera de su asa, y quien lo coge por ahí quiere estirarlo. */
    function startHandle(eventEl: HTMLElement, x: number): HTMLElement | null {
        const handle = eventEl.querySelector<HTMLElement>('.kore-calendar-resize-x[data-kore-resize="start"]');
        const box = handle?.getBoundingClientRect();
        return box?.width && (isRtl(eventEl) ? x >= box.right : x <= box.left) ? handle : null;
    }

    /** En `window`, antes que quien cierra los paneles desde el documento. */
    function onPress(): void {
        // El velo de carga está siempre en la página, escondido y con un texto de 1 px para el
        // lector de pantalla: cuenta lo que se ve dentro.
        wasCovered = [...document.querySelectorAll('[data-kore-layer]:not([role=region])')]
            .some((layer) => !layer.contains(settings.root.value) && [...layer.children].some((child) => child.getBoundingClientRect().height > 1));
    }

    function onPointerdown(event: PointerEvent): void {
        const root = settings.root.value;
        const origin = event.target as HTMLElement;
        dropLost();
        if (!root || drag || grab || event.button !== 0 || event.ctrlKey) return;
        const eventEl = origin.closest<HTMLElement>('[data-kore-event]');
        const control = origin.closest('button, a, input, select, textarea, [contenteditable]');
        const handle = origin.closest<HTMLElement>('[data-kore-resize]') ?? (eventEl && startHandle(eventEl, event.clientX));
        const { rules } = settings.board();
        const key = eventEl?.dataset.koreEvent ?? null;
        const item = itemOf(key);
        let type: Drag['type'];
        if (eventEl) {
            // Un control dentro del slot `event` es suyo.
            if (!item || settings.isSaving(item.key) || (control && control !== eventEl && eventEl.contains(control))) return;
            if (handle && canResize(item, rules)) type = 'resize';
            else if (canMove(item, rules)) type = 'move';
            else return;
        } else {
            // Con un menú o el panel de «+N más» abiertos, pulsar fuera solo los cierra.
            if (!rules.creatable || wasCovered || control || !origin.closest('[data-kore-lane]')) return;
            type = 'select';
        }
        const from = hitAt(event.clientX, event.clientY);
        if (!from) return;
        const isTouch = event.pointerType === 'touch';
        drag = {
            type, from, isTouch,
            to: from,
            pointer: event.pointerId,
            key: item?.key ?? null,
            fromStart: handle?.dataset.koreResize === 'start',
            startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
            low: { x: event.clientX, y: event.clientY },
            high: { x: event.clientX, y: event.clientY },
            hold: isTouch ? setTimeout(begin, HOLD) : undefined,
            isActive: false,
            isOut: false,
            frame: 0,
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        window.addEventListener('scroll', update, true);
        window.addEventListener('keydown', onEscape, true);
        window.addEventListener('touchmove', block, { passive: false });
        window.addEventListener('contextmenu', block, true);
        window.addEventListener('dragstart', onNativeDrag, true);
    }

    function onMove(event: PointerEvent): void {
        if (event.pointerId !== drag?.pointer) return;
        drag.x = event.clientX;
        drag.y = event.clientY;
        for (const axis of ['x', 'y'] as const) {
            drag.low[axis] = Math.min(drag.low[axis], drag[axis]);
            drag.high[axis] = Math.max(drag.high[axis], drag[axis]);
        }
        if (drag.isActive) return update();
        const moved = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
        // Se movió antes de tiempo: era un desplazamiento de la página.
        if (drag.isTouch) return void (moved > 8 && stop(false));
        if (moved > SLOP) begin();
    }

    function onUp(event: PointerEvent): void {
        if (event.pointerId === drag?.pointer) stop(event.type === 'pointerup');
    }

    /** Escape cancela el arrastre, no cierra el modal que lo contiene. */
    function onEscape(event: KeyboardEvent): void {
        if (event.key !== 'Escape' || !drag?.isActive) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        stop(false);
    }

    /** Con algo levantado, el dedo no desplaza la página ni abre el menú del enlace. */
    const block = (event: Event): void => {
        if (drag?.isActive && event.cancelable) event.preventDefault();
    };
    const onNativeDrag = (event: Event): void => event.preventDefault();

    /** Soltar encima de un evento no lo abre. */
    function onClickCapture(event: Event): void {
        if (!suppressClick && !grab) return;
        suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
    }

    function clear(): void {
        preview.value = rejection.value = heldKey.value = heldLane.value = null;
    }

    function stop(isDrop: boolean): void {
        if (!drag) return;
        const done = drag;
        drag = null;
        clearTimeout(done.hold);
        cancelAnimationFrame(done.frame);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        window.removeEventListener('scroll', update, true);
        window.removeEventListener('keydown', onEscape, true);
        window.removeEventListener('touchmove', block);
        window.removeEventListener('contextmenu', block, true);
        window.removeEventListener('dragstart', onNativeDrag, true);
        if (!done.isActive) {
            // Un solo clic en un hueco también lo elige.
            if (isDrop && done.type === 'select') {
                const hole = selectBetween(done.from, done.from);
                settings.select(hole.allDay ? hole : { ...hole, end: hole.start + settings.timedSeconds() }, hole);
            }
            return;
        }
        document.body.style.userSelect = document.body.style.webkitUserSelect = '';
        document.documentElement.style.cursor = '';
        // El clic llega justo después de soltar, o no llega.
        suppressClick = true;
        setTimeout(() => (suppressClick = false));
        const item = itemOf(done.key);
        clear();
        if (!isDrop) return;
        if (done.isOut) return settings.sayCancelled();
        if (done.type === 'select') settings.select(selectBetween(done.from, done.to));
        else if (item) void settings.commit(item, requestOf(done, item));
    }

    // ── Teclado ────────────────────────────────────────────────────

    /** El día siguiente o el anterior, sin contar los que no se enseñan. */
    function besideDay(at: Marker, way: number): Marker {
        const hidden = settings.hiddenDays();
        let next = addDays(at, way);
        for (let i = 0; i < 7 && hidden.includes(weekdayOf(next)); i++) next = addDays(next, way);
        return next;
    }

    /** Lo que hace cada flecha depende de lo que haya en esa dirección: días, horas o recursos. */
    function step(held: Grab, item: CalendarItem, key: string, isRtlView: boolean): void {
        const { lane } = held;
        const isSide = key === 'ArrowLeft' || key === 'ArrowRight';
        const way = key === 'ArrowDown' || (key === 'ArrowRight') !== (isSide && isRtlView) ? 1 : -1;
        const shift = (by: Marker): void => {
            held.start += by;
            held.end += by;
        };
        const byDay = item.allDay || isDayLane(lane);

        if (held.isResize) {
            // Su último día: el final no entra.
            const last = startOfDay(held.end - 1);
            const end = byDay || (isSide && lane.kind !== 'timeline')
                ? held.end + besideDay(last, way) - last
                : stepFrom(held.end, way * lane.step, settings.board().rules);
            held.end = Math.max(end, held.start + (byDay && !item.allDay ? Math.min(DAY, item.end - item.start) : leastOf(item, lane.step)));
            return;
        }
        if (lane.kind === 'timeline' && !isSide) {
            const rows = settings.rows();
            const next = rows[rows.indexOf(held.resource) + way];
            if (next && settings.board().rules.resourceEditable) held.resource = next;
            return;
        }
        const columns = isSide && lane.kind !== 'timeline' ? settings.columns() : [];
        if (columns.some(({ resource }) => resource !== null)) {
            // Por recurso, la columna de al lado es otra sala u otro día. La de «Sin recurso» va detrás de las salas de su día.
            const day = held.start - (held.start % DAY);
            const next = held.resource === null
                ? (way < 0 ? columns.findLast(({ date }) => date === day) : undefined)
                : columns[columns.findIndex(({ date, resource }) => date === day && resource === held.resource) + way];
            const isOpen = next && (next.resource === held.resource || settings.board().rules.resourceEditable);
            if (isOpen) {
                held.resource = next.resource;
                return shift(next.date - day);
            }
            // Sin recurso no hay sala de al lado: cambia de día.
            if (held.resource !== null) return;
        }
        if (lane.kind === 'day' && !isSide) return shift(way * 7 * DAY);
        if (byDay || (isSide && lane.kind !== 'timeline')) return shift(besideDay(held.start, way) - held.start);
        shift(way * lane.step);
    }

    const grabRequest = (held: Grab, item: CalendarItem): GestureRequest => (held.isResize
        ? { action: 'resize', key: item.key, edge: held.end, fromStart: false }
        : { action: 'move', key: item.key, start: held.start, allDay: item.allDay, resourceId: held.resource, fromResourceId: held.resource === null ? null : held.lane.resource });

    function release(): void {
        grab = null;
        clear();
    }

    /** Va en la fase de captura: con un evento agarrado, las teclas son suyas. */
    function onKeydown(event: KeyboardEvent): void {
        const target = event.target as HTMLElement;
        const handled = (): void => {
            event.preventDefault();
            event.stopPropagation();
        };

        if (!grab) {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || drag) return;
            if (event.key === 'Enter' && settings.board().rules.creatable && target.dataset.koreCalendarCell !== undefined) {
                const el = target.closest<HTMLElement>('[data-kore-lane]') ?? settings.root.value?.querySelector<HTMLElement>(`[data-kore-lane-cell="${target.dataset.koreCalendarCell}"]`);
                if (!el) return;
                handled();
                const lane = readLane(el);
                settings.select({ start: lane.start, end: lane.end, allDay: true, resource: lane.resource });
                return;
            }
            const item = itemOf(target.dataset.koreEvent ?? null);
            const el = target.closest<HTMLElement>('[data-kore-lane]');
            const { rules } = settings.board();
            if (event.key !== ' ' || !item || !el || settings.isSaving(item.key) || !(canMove(item, rules) || canResize(item, rules))) return;
            handled();
            if (event.repeat) return;
            const lane = readLane(el);
            grab = { key: item.key, lane, start: item.start, end: item.end, resource: lane.resource, isResize: false };
            heldKey.value = item.key;
            heldLane.value = lane;
            preview.value = { start: item.start, end: item.end, allDay: item.allDay, resource: lane.resource };
            settings.say(item, 'grabbed', preview.value, null);
            return;
        }

        const held = grab;
        const item = itemOf(held.key);
        if (!item) return release();
        if (/^Arrow/.test(event.key)) {
            handled();
            const { rules } = settings.board();
            // Si no se puede mover, las flechas solas también lo estiran.
            const isResize = canResize(item, rules) && (event.shiftKey || !canMove(item, rules));
            if (isResize !== held.isResize) {
                // Un solo cambio cada vez: o se mueve o se estira.
                Object.assign(held, { start: item.start, end: item.end, resource: held.lane.resource, isResize });
            }
            step(held, item, event.key, isRtl(settings.root.value!));
            const decision = decide(item, grabRequest(held, item), settings.board());
            show(item, decision, held.resource, { start: held.start, end: held.end, allDay: item.allDay, resource: held.resource });
            settings.say(item, isResize ? 'resizing' : 'moving', preview.value!, decision);
            void nextTick(() => settings.root.value?.querySelector('[data-kore-preview]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
        } else if (event.key === 'Escape' || event.key === 'Tab') {
            if (event.key === 'Escape') handled();
            settings.sayCancelled();
            release();
        } else if (event.key === 'Enter' || event.key === ' ') {
            handled();
            if (event.repeat) return;
            const request = grabRequest(held, item);
            release();
            const saving = settings.commit(item, request);
            // Ya se ve en su sitio nuevo, aunque tarde en guardarse.
            void refocus(item);
            void saving.then(() => refocus(item));
        } else if (!/^(Shift|Control|Alt|Meta)$/.test(event.key)) {
            handled();
        }
    }

    /** Al cambiar de día o de fila, su elemento puede ser otro. */
    async function refocus(item: CalendarItem): Promise<void> {
        await nextTick();
        const root = settings.root.value;
        if (!root || (document.activeElement && document.activeElement !== document.body)) return;
        const find = (name: string, value: string): HTMLElement | null => root.querySelector(`[data-kore-${name}="${CSS.escape(value)}"]`);
        const el = find('event', item.key) ?? find('event-id', String(item.event.id)) ?? root.querySelector<HTMLElement>('[data-kore-calendar-cell][tabindex="0"]');
        // Se ha ido de la vista: al calendario, y no al principio de la página.
        if (!el) root.tabIndex = -1;
        (el ?? root).focus({ preventScroll: true });
    }

    /** Irse a otro sitio lo suelta donde estaba. */
    function onFocusout(event: FocusEvent): void {
        if (!grab || (event.target as HTMLElement).dataset.koreEvent !== grab.key) return;
        settings.sayCancelled();
        release();
    }

    const cancel = (): void => {
        stop(false);
        if (!grab) return;
        settings.sayCancelled();
        release();
    };
    // Si llega otra lista a mitad, lo que se estaba moviendo puede no existir ya.
    watch(() => heldKey.value !== null && !itemOf(heldKey.value), (isGone) => isGone && cancel());
    /** Safari y Firefox no avisan si se quita de la página el elemento que tenía el foco: sin él no llegan las teclas. */
    function dropLost(): void {
        if (grab && (document.activeElement as HTMLElement | null)?.dataset.koreEvent !== grab.key) cancel();
    }
    // Lo que otro acaba de guardar, o unas reglas nuevas, pueden cambiar si cabe.
    watch(settings.board, () => {
        update();
        dropLost();
    }, { flush: 'post' });
    onDeactivated(cancel);
    onMounted(() => window.addEventListener('pointerdown', onPress, true));
    onBeforeUnmount(() => window.removeEventListener('pointerdown', onPress, true));
    onBeforeUnmount(cancel);

    return {
        preview,
        isInvalid: computed(() => rejection.value !== null),
        heldKey,
        heldLane,
        cancel,
        onPointerdown,
        onClickCapture,
        onKeydown,
        onFocusout,
    };
}
