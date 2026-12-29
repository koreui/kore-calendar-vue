<script lang="ts">
/** El hueco elegido: `2026-10-12 09:00`, o `2026-10-12` si son días enteros. */
export interface KoreCalendarSelection {
    start: string;
    end: string;
    allDay: boolean;
    resourceId: string | number | null;
}

export interface KoreCalendarFormOptions {
    /** Un campo para que se repita. Las fechas las calcula el servidor. */
    repeat?: boolean;
}
</script>

<script setup lang="ts" generic="Meta = unknown">
import { computed, getCurrentInstance, nextTick, onBeforeUpdate, onMounted, provide, reactive, shallowReactive, shallowRef, useId, useSlots, useTemplateRef, watch, type ShallowRef, type Slot } from 'vue';
import { colorStyle, isKnownColor } from '../color';
import { CALENDAR_CONTEXT, type CalendarContext, type KoreCalendarEventSlot } from '../composables/calendar-context';
import { useNow } from '../composables/now';
import { usePointerMode } from '../composables/pointer-mode';
import { useReadableStack } from '../composables/readable-stack';
import { useCalendarSettings, type KoreCalendarSettings } from '../config';
import { readEvents, type CalendarItem, type KoreCalendarEvent } from '../data/events';
import { eventOrder } from '../data/order';
import { readResources, withoutResource, type KoreCalendarResource } from '../data/resources';
import { createFormatter } from '../format';
import { useCalendarChanges, type KoreCalendarChange, type KoreCalendarScope } from '../interaction/changes';
import { useCalendarGestures } from '../interaction/gestures';
import { startOf, type FormStart } from '../interaction/form';
import { canEdit, canMove, canResize, checkPlacement, resolveRules, type Board, type KoreCalendarRules } from '../interaction/rules';
import type { Preview } from '../interaction/lanes';
import { layoutList } from '../layout/list';
import { layoutMonth } from '../layout/month';
import { layoutTimeGrid } from '../layout/time-grid';
import { layoutTimeline } from '../layout/timeline';
import { replaceText } from '../text';
import { parseHours, parseTime, type KoreBusinessHours } from '../time/hours';
import { DAY, formatDate, MINUTE, parseMarker, secondsOfDay, startOfDay, type Marker } from '../time/marker';
import { intersects } from '../time/range';
import { isSkipped } from '../time/zone';
import { KORE_CALENDAR_VIEWS, viewRange, type KoreCalendarView } from '../time/view';
import CalendarForm from './CalendarForm.vue';
import CalendarList from './CalendarList.vue';
import CalendarScope from './CalendarScope.vue';
import CalendarMonth from './CalendarMonth.vue';
import CalendarTimeGrid from './CalendarTimeGrid.vue';
import CalendarTimeline from './CalendarTimeline.vue';
import CalendarToolbar from './CalendarToolbar.vue';

const props = withDefaults(
    defineProps<KoreCalendarSettings & {
        events?: readonly KoreCalendarEvent<Meta>[];
        resources?: readonly KoreCalendarResource[];
        /** `true`: de lunes a viernes, de 9 a 17. */
        businessHours?: KoreBusinessHours;
        /** Solo para saber qué hora es: las de los eventos ya vienen en ella. */
        timezone?: string;
        /** La hora actual al pintar la página, `2026-10-12 09:00`. */
        now?: string;
        /** Faltan fechas de alguna serie. Lo dice el servidor. */
        truncated?: boolean;
        loading?: boolean;
        toolbar?: boolean;
        /** Qué se puede cambiar. De fábrica, nada. */
        rules?: KoreCalendarRules;
        /** Pulsar un evento abre su formulario, y elegir un hueco, el de uno nuevo. Lo que se puede lo dice `rules`. */
        form?: boolean | KoreCalendarFormOptions;
        /** Guarda un cambio. Si falla, el evento vuelve a donde estaba, con el mensaje del error. */
        action?: (change: KoreCalendarChange<Meta>) => unknown;
        /** Ofrece «Deshacer» al mover y al cambiar la duración. */
        undoable?: boolean;
    }>(),
    {
        events: () => [],
        resources: () => [],
        rules: () => ({}),
        toolbar: true,
        // Sin esto, un booleano que no se pone sería `false` y taparía el ajuste de la aplicación.
        weekNumbers: undefined,
        fixedWeeks: undefined,
        showNonCurrentDates: undefined,
        slotEventOverlap: undefined,
        datesAboveResources: undefined,
        showUnassigned: undefined,
        eventOrderStrict: undefined,
        nowIndicator: undefined,
        highlightConflicts: undefined,
    },
);

const viewModel = defineModel<KoreCalendarView>('view');
/** `2026-10-12`. Hoy si no se dice. */
const dateModel = defineModel<string>('date');

const emit = defineEmits<{
    'event-click': [event: KoreCalendarEvent<Meta>, native: Event];
    'update:events': [events: KoreCalendarEvent<Meta>[]];
    /** Ya está guardado. */
    change: [change: KoreCalendarChange<Meta>];
    'action-error': [error: unknown, change: KoreCalendarChange<Meta>];
    /** Se ha elegido un hueco, con `rules.creatable`. `end` no entra. */
    select: [selection: KoreCalendarSelection];
    /** Al montar y cada vez que se ven otros días: es lo que hay que pedir. `end` no entra. */
    'range-change': [range: { view: KoreCalendarView; date: string; start: string; end: string }];
}>();

defineSlots<{
    event?(props: KoreCalendarEventSlot<Meta>): unknown;
    resource?(props: { resource: KoreCalendarResource; depth: number }): unknown;
    toolbar?(props: { title: string; view: KoreCalendarView; views: readonly KoreCalendarView[]; previous: () => void; today: () => void; next: () => void; setView: (view: KoreCalendarView) => void }): unknown;
    actions?(): unknown;
    empty?(): unknown;
    /** Más campos en el formulario. Lo que se escriba en `meta` llega en el cambio. */
    form?(props: { meta: Record<string, any>; event: KoreCalendarEvent<Meta> | null }): unknown;
}>();

const slots = useSlots();
const instance = getCurrentInstance();
// Ni los slots ni quién escucha son reactivos, y un `v-if` o un `v-for` los cambia.
const eventSlot = shallowRef(slots.event);
const isListening = shallowRef(false);
const readOutside = (): void => {
    eventSlot.value = slots.event;
    isListening.value = Boolean(instance?.vnode.props?.onEventClick);
};
readOutside();
onBeforeUpdate(readOutside);

const resolve = useCalendarSettings();
const resolved = computed(() => resolve(props));
const settings = computed(() => resolved.value.settings);
const formatter = computed(() => createFormatter(settings.value.locale, settings.value.formats));

const warn = (what: string, id: string | number, reason: string): void => {
    if (process.env.NODE_ENV !== 'production') console.warn(`[kore-calendar] ${what} «${id}»: ${reason}.`);
};

const read = computed(() => readEvents(
    props.events as readonly KoreCalendarEvent[],
    { timedSeconds: settings.value.defaultMinutes * MINUTE, allDayDays: settings.value.defaultAllDayDays },
    (event, reason) => warn('Evento', event.id, reason),
));
const nodes = computed(() => readResources(props.resources, settings.value.locale, (resource, reason) => warn('Recurso', resource.id, reason)));
const resourceColors = computed(() => new Map(nodes.value.map(({ id, resource }) => [id, resource.color])));

/** Los que el navegador no entiende: el evento se queda con el color de fábrica. */
const unknownColors = shallowReactive(new Set<string>());
const styleOf = (color: string | null | undefined) => (color && unknownColors.has(color) ? undefined : colorStyle(color));
// Al montar y no antes: en el servidor no se puede saber.
onMounted(() => watch([() => props.events, () => props.resources], () => {
    for (const color of new Set([...props.events, ...props.resources].map(({ color }) => color))) {
        if (!color || unknownColors.has(color) || isKnownColor(color)) continue;
        unknownColors.add(color);
        warn('Color', color, 'el navegador no lo entiende');
    }
}, { immediate: true }));

const now = useNow(() => props);
const hours = computed(() => parseHours(props.businessHours));

const text: CalendarContext['text'] = (key, values = {}) => replaceText(resolved.value.messages[key], values);

const titleOf: CalendarContext['titleOf'] = ({ event }) => (String(event.title ?? '').trim() ? String(event.title) : text('untitled'));

const rules = computed(() => resolveRules(props.rules, {
    slotMinutes: settings.value.slotMinutes,
    slotMin: parseTime(settings.value.slotMinTime),
    timedSeconds: settings.value.defaultMinutes * MINUTE,
    allDayDays: settings.value.defaultAllDayDays,
}));
const byResourceId = computed(() => new Map(nodes.value.map((node) => [node.id, node])));
/** Con lo que se está guardando ya en su sitio nuevo. */
const board = computed<Board>(() => ({ items: items.value, rules: rules.value, hours: hours.value, resources: byResourceId.value }));

const announcement = shallowRef('');
function announce(message: string): void {
    // Vaciarlo antes: el mismo texto dos veces no se volvería a leer.
    announcement.value = '';
    void nextTick(() => (announcement.value = message));
}
const asking = shallowRef<{ title: string; question: string; choose: (scope: KoreCalendarScope | null) => void; returnFocus: () => HTMLElement | null | undefined } | null>(null);
const root = useTemplateRef<HTMLElement>('root');
const timeline = useTemplateRef<InstanceType<typeof CalendarTimeline>>('timeline');
const id = useId();
const { items, commit, submit, remove, isSaving, reasonOf, refuse, describe, write } = useCalendarChanges({
    base: read,
    board,
    context: reactive({ text, formatter, titleOf }),
    resourceId: (own) => byResourceId.value.get(own)?.resource.id ?? own,
    action: () => props.action as ((change: KoreCalendarChange) => unknown) | undefined,
    isUndoable: () => props.undoable,
    askScope: (item, type) => new Promise((resolve) => {
        const opener = document.activeElement;
        const isLoose = (): boolean => !opener?.isConnected || opener === document.body;
        asking.value = {
            // Al arrastrar con el ratón no había foco al que volver.
            returnFocus: () => (isLoose() ? (elementOf(item) ?? firstStop()) : undefined),
            title: text(`scope_${type}`),
            question: text('scope_question', { title: titleOf(item) }),
            choose(scope) {
                asking.value = null;
                resolve(scope);
                // «Solo este» pone otro evento en su lugar, y el que acaba de recibir el foco se va.
                if (isLoose()) for (const delay of [50, 400]) setTimeout(() => {
                    if (document.activeElement === document.body) (elementOf(item) ?? firstStop())?.focus({ preventScroll: true });
                }, delay);
            },
        };
    }),
    announce,
    onEvents: (replace) => emit('update:events', replace(props.events as readonly KoreCalendarEvent[]) as KoreCalendarEvent<Meta>[]),
    onChange: (change) => emit('change', change as KoreCalendarChange<Meta>),
    onError: (error, change) => emit('action-error', error, change as KoreCalendarChange<Meta>),
});
const byKey = computed(() => new Map(items.value.map((item) => [item.key, item])));
const backgrounds = computed(() => items.value.filter(({ display }) => display === 'background'));
const compare = computed(() => eventOrder(settings.value.eventOrder, settings.value.locale));

const views = computed(() => {
    const known = KORE_CALENDAR_VIEWS as readonly string[];
    const list = [...new Set(settings.value.views)].filter((view) => known.includes(view) && (nodes.value.length || !/^(?:resource|timeline)-/.test(view)));
    return list.length ? list : (['month'] as KoreCalendarView[]);
});
const view = computed<KoreCalendarView>(() => views.value.find((name) => name === viewModel.value) ?? views.value[0]!);
const date = computed<Marker>(() => startOfDay((dateModel.value ? parseMarker(dateModel.value) : null) ?? now.value));

const range = computed(() => {
    const { firstDay, weekNumbers, hiddenDays, fixedWeeks, showNonCurrentDates } = settings.value;
    return viewRange(view.value, date.value, {
        week: { firstDay, numbering: weekNumbers === 'january' ? 'january' : 'iso' },
        hiddenDays,
        fixedWeeks,
        showNonCurrentDates,
    });
});
const title = computed(() => formatter.value.title(range.value));
const slotSpan = computed(() => {
    const [min, max] = [parseTime(settings.value.slotMinTime), parseTime(settings.value.slotMaxTime)];
    if (max <= min) throw new Error('[kore-calendar] `slotMaxTime` tiene que ser posterior a `slotMinTime`.');
    return { min, max };
});

/** Su columna también ocupa. */
const hasUnassigned = computed(() => settings.value.showUnassigned && withoutResource(items.value, nodes.value).some((item) => range.value.days.some((day) => intersects(item, { start: day, end: day + DAY }))));
const readableStack = useReadableStack(root, () => range.value.days.length * (view.value.startsWith('resource-') ? Math.max(1, nodes.value.length + Number(hasUnassigned.value)) : 1));

const layout = computed(() => {
    const own = settings.value;
    const common = { compare: compare.value, strict: own.eventOrderStrict, hours: hours.value, nextDayThreshold: parseTime(own.nextDayThreshold), unassigned: own.showUnassigned };
    const name = view.value;
    if (name === 'list') return layoutList(range.value, items.value, now.value, common);
    if (name === 'month') {
        return layoutMonth(range.value, items.value, now.value, {
            ...common,
            maxEvents: own.maxEvents,
            maxRows: own.maxEventRows,
            weekNumbers: own.weekNumbers ? { firstDay: own.firstDay, numbering: own.weekNumbers === 'january' ? 'january' : 'iso' } : null,
        });
    }
    if (name.startsWith('timeline-')) {
        const slot = own.timelineSlotMinutes;
        const minutes = typeof slot === 'number' ? slot : slot[name] ?? (name === 'timeline-day' ? 60 : 1440);
        return layoutTimeline(range.value, items.value, now.value, { ...common, resources: nodes.value, slotSeconds: minutes * MINUTE, readable: true });
    }
    return layoutTimeGrid(range.value, items.value, now.value, {
        ...common,
        resources: name.startsWith('resource-') ? nodes.value : null,
        datesAboveResources: own.datesAboveResources,
        slotMin: slotSpan.value.min,
        slotMax: slotSpan.value.max,
        slotSeconds: own.slotMinutes * MINUTE,
        minSeconds: own.eventMinMinutes * MINUTE,
        shortSeconds: own.eventShortMinutes * MINUTE,
        maxStack: own.maxStack === 'auto' ? readableStack.value : own.maxStack,
        overlap: own.slotEventOverlap,
        allDayMaxRows: own.allDayMaxRows,
    });
});

const setDate = (at: Marker): void => void (dateModel.value = formatDate(at));
const setView = (name: KoreCalendarView): void => void (viewModel.value = name);
const previous = (): void => setDate(range.value.previous);
const next = (): void => setDate(range.value.next);
const today = (): void => setDate(now.value);

const CONFLICT_TITLES = 3;
function conflictLabel(item: CalendarItem): string | null {
    if (!settings.value.highlightConflicts) return null;
    const { conflictsWith = [], conflictCount } = item.event;
    const titles = [...new Set(conflictsWith.flatMap((key) => {
        const other = byKey.value.get(key);
        return other ? titleOf(other) : [];
    }))];
    if (!titles.length) return null;
    const named = titles.slice(0, CONFLICT_TITLES).map((name) => text('event_quoted', { title: name })).join(', ');
    const more = (conflictCount ? conflictCount - conflictsWith.length : 0) + Math.max(0, titles.length - CONFLICT_TITLES);
    return text('conflict', { with: more > 0 ? text('conflict_more', { titles: named, count: more }) : named });
}

const gestures = useCalendarGestures({
    root,
    board: () => board.value,
    find: (key) => byKey.value.get(key),
    isSaving,
    hiddenDays: () => settings.value.hiddenDays,
    timedSeconds: () => rules.value.timedSeconds,
    rows: () => timeline.value?.resourceIds ?? [],
    columns: () => {
        if (layout.value.kind !== 'time-grid') return [];
        const all = layout.value.columns.map(({ date: day, resource }) => ({ date: day, resource: resource?.id ?? null }));
        // La de «sin recurso» no es un sitio al que llevar nada.
        const own = all.filter(({ resource }) => resource !== null);
        return own.length ? own : all;
    },
    commit,
    select(whole: Preview, short?: Preview) {
        const check = ({ resource, ...to }: Preview) => checkPlacement({ ...to, resourceIds: resource === null ? [] : [resource] }, null, board.value);
        const rejected = check(whole);
        const isShort = rejected && short && !check(short);
        if (rejected && !isShort) return refuse('create_rejected', rejected);
        const { start, end, allDay, resource } = isShort ? short : whole;
        emit('select', { start: write(start, allDay), end: write(end, allDay), allDay, resourceId: resource === null ? null : byResourceId.value.get(resource)?.resource.id ?? resource });
        if (props.form) openForm(null, { start, end, allDay, resourceId: resource });
    },
    say(item, state, to, decision) {
        const placement = { ...to, resourceIds: [] };
        const where = to.resource === null ? '' : `, ${byResourceId.value.get(to.resource)?.resource.title ?? to.resource}`;
        const what = describe(state === 'resizing' ? 'resize' : 'move', item, placement) + where;
        const more = state === 'grabbed' ? text('kbd_grabbed') : decision && 'rejected' in decision ? reasonOf(decision.rejected) : '';
        announce(state === 'grabbed' ? `${titleOf(item)}. ${more}` : `${what}. ${more}`.trim());
    },
    sayCancelled: () => announce(text('kbd_cancelled')),
});
const isInteractive = computed(() => view.value !== 'list' && (rules.value.editable || rules.value.creatable || read.value.some(({ event }) => event.canMove || event.canResize)));
// En otra vista o en otras fechas, lo que se arrastraba ya no está debajo.
watch(() => [view.value, range.value.render.start, range.value.render.end].join(), () => gestures.cancel());

/** Cada vez que se abre es otro formulario, con sus datos. */
const editing = shallowRef<{ key: number; item: CalendarItem | null; opened: FormStart; opener: Element | null } | null>(null);
let formCount = 0;
function openForm(item: CalendarItem | null, opened: FormStart): void {
    editing.value = { key: ++formCount, item, opened, opener: document.activeElement };
}
const isEditable = (item: CalendarItem): boolean => Boolean(props.form) && canEdit(item, rules.value);
const isSkippedHere = (at: Marker): boolean => isSkipped(at, props.timezone);
const formCan = computed(() => {
    const item = editing.value?.item;
    const isMovable = !item || canMove(item, rules.value);
    return { move: isMovable, resize: !item || canResize(item, rules.value), resource: isMovable && (!item || rules.value.resourceEditable) };
});
const elementOf = (item: CalendarItem): HTMLElement | null | undefined =>
    root.value?.querySelector<HTMLElement>(`[data-kore-event="${CSS.escape(item.key)}"], [data-kore-event-id="${CSS.escape(String(item.event.id))}"]`);
const firstStop = (): HTMLElement | null | undefined => root.value?.querySelector<HTMLElement>('[data-kore-calendar-cell][tabindex="0"], button:not([disabled])');
function returnFocus(): HTMLElement | null | undefined {
    const item = editing.value?.item;
    const own = item && elementOf(item);
    if (own) return own;
    const { opener, opened } = editing.value ?? {};
    if (opener?.isConnected && opener !== document.body) return undefined;
    // Ya no está, o se eligió un hueco con el ratón: su día, o el calendario.
    return root.value?.querySelector<HTMLElement>(`[data-kore-calendar-day="${startOfDay(opened?.start ?? 0)}"]`)
        ?? firstStop();
}

function openEvent(item: CalendarItem, native: Event): void {
    emit('event-click', item.event as KoreCalendarEvent<Meta>, native);
    if (isEditable(item) && !native.defaultPrevented && !isSaving(item.key)) openForm(item, startOf(item));
}

/** Abre el formulario de un evento nuevo. Sin decir cuándo, a la próxima hora, en el día que se ve. */
function create(at: Partial<KoreCalendarSelection> = {}): void {
    const { active, date: day } = range.value;
    const isNow = now.value >= active.start && now.value < active.end;
    const step = Math.max(rules.value.snap, 30 * MINUTE);
    const guess = isNow ? startOfDay(now.value) + Math.ceil(secondsOfDay(now.value) / step) * step : day + parseTime(settings.value.scrollTime);
    const start = (at.start ? parseMarker(at.start) : null) ?? guess;
    const allDay = at.allDay ?? /^\d{4}-\d{2}-\d{2}$/.test(at.start ?? '');
    const end = (at.end ? parseMarker(at.end) : null) ?? (allDay ? startOfDay(start) + rules.value.allDayDays * DAY : start + rules.value.timedSeconds);
    openForm(null, { start: allDay ? startOfDay(start) : start, end, allDay, resourceId: at.resourceId == null ? null : String(at.resourceId) });
}

/** Abre el formulario de un evento de los que se ven, por su clave o su id. */
function edit(which: string | number): void {
    const item = items.value.find(({ key }) => key === String(which)) ?? items.value.find(({ event }) => String(event.id) === String(which));
    if (item && isEditable(item)) openForm(item, startOf(item));
}

usePointerMode(root);

provide(CALENDAR_CONTEXT, reactive({
    settings,
    formatter,
    text,
    titleOf,
    colorOf: (item: CalendarItem) => styleOf(item.event.color ?? item.resourceIds.map((id) => resourceColors.value.get(id)).find(Boolean)),
    resourceColor: ({ color }: KoreCalendarResource) => styleOf(color),
    conflictLabel,
    isClickable: (item: CalendarItem) => isListening.value || isEditable(item),
    click: openEvent,
    isInteractive,
    isCreatable: computed(() => isInteractive.value && rules.value.creatable),
    snap: computed(() => rules.value.snap),
    canMove: (item: CalendarItem) => isInteractive.value && canMove(item, rules.value),
    canResize: (item: CalendarItem) => isInteractive.value && canResize(item, rules.value),
    preview: gestures.preview,
    isInvalid: gestures.isInvalid,
    heldKey: gestures.heldKey,
    heldLane: gestures.heldLane,
    isSaving,
    helpId: `${id}-mover`,
    createHelpId: `${id}-crear`,
    eventSlot: eventSlot as unknown as ShallowRef<Slot<KoreCalendarEventSlot> | undefined>,
}) as unknown as CalendarContext);

const shown = computed(() => {
    const { active, date: day } = range.value;
    // Pasadas las 24:00, la última columna enseña la madrugada del día siguiente.
    const isGrid = layout.value.kind === 'time-grid';
    const [before, after] = isGrid ? [Math.min(0, slotSpan.value.min), Math.max(0, slotSpan.value.max - DAY)] : [0, 0];
    return { view: view.value, date: formatDate(day), start: formatDate(active.start + before), end: formatDate(active.end + after + DAY - 1) };
});
const emitRange = (): void => emit('range-change', shown.value);
onMounted(() => {
    const { mobileView } = settings.value;
    const isNarrow = typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
    if (!isNarrow || !mobileView || mobileView === view.value || !views.value.includes(mobileView)) return emitRange();
    setView(mobileView);
    // Quien lleva `view` puede no aceptarla, y aun así necesita saber qué se ve.
    void nextTick(() => view.value !== mobileView && emitRange());
});
watch(shown, (is, was) => {
    if (is.view !== was.view || is.date !== was.date || is.start !== was.start || is.end !== was.end) emitRange();
});

/** Re Pág y Av Pág cambian de periodo y la T vuelve a hoy, si no se está escribiendo. */
function onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as Element).closest('input, textarea, select, [contenteditable]')) return;
    const act = { PageUp: previous, PageDown: next, t: today, T: today }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
    // El evento que tenía el foco era del periodo de antes; sin foco dentro, la tecla siguiente no llegaría aquí.
    void nextTick(() => {
        if (document.activeElement === document.body) (root.value?.querySelector<HTMLElement>('[data-kore-calendar-cell][tabindex="0"]') ?? firstStop())?.focus({ preventScroll: true });
    });
}

const listeners = {
    pointerdown: gestures.onPointerdown,
    clickCapture: gestures.onClickCapture,
    keydownCapture: gestures.onKeydown,
    focusout: gestures.onFocusout,
};

defineExpose({ previous, next, today, create, edit });
</script>

<template>
    <div ref="root" :lang="settings.locale" class="kore-calendar isolate w-full space-y-3" :aria-busy="loading || undefined" @keydown="onKeydown" v-on="isInteractive ? listeners : {}">
        <template v-if="toolbar">
            <slot name="toolbar" :title :view :views :previous :today :next :set-view>
                <CalendarToolbar :title :view :views :loading :creatable="Boolean(form) && rules.creatable" @create="create()" @previous="previous" @today="today" @next="next" @view="setView">
                    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
                </CalendarToolbar>
            </slot>
        </template>
        <p v-if="truncated" role="status" class="text-sm text-kore-warning-text">{{ text('truncated') }}</p>
        <CalendarMonth v-if="layout.kind === 'month'" :layout :title :backgrounds />
        <CalendarList v-else-if="layout.kind === 'list'" :layout :title :loading>
            <template v-if="$slots.empty" #empty><slot name="empty" /></template>
        </CalendarList>
        <CalendarTimeline v-else-if="layout.kind === 'timeline'" ref="timeline" :key="view" :layout :title :axis="range.render" :now :backgrounds>
            <template v-if="$slots.resource" #resource="scope"><slot name="resource" v-bind="scope" /></template>
        </CalendarTimeline>
        <CalendarTimeGrid v-else :layout :title :slot-min="slotSpan.min" :slot-max="slotSpan.max" :backgrounds />
        <template v-if="isInteractive">
            <span :id="`${id}-mover`" hidden>{{ text('kbd_help') }}{{ nodes.length ? ` ${text('kbd_resources')}` : '' }}</span>
            <span :id="`${id}-crear`" hidden>{{ text('kbd_create') }}</span>
            <span class="sr-only" aria-live="assertive" aria-atomic="true">{{ announcement }}</span>
        </template>
        <CalendarForm
            v-if="editing"
            :key="editing.key"
            :item="editing.item"
            :opened="editing.opened"
            :resources="nodes"
            :can="formCan"
            :is-skipped="isSkippedHere"
            :with-repeat="typeof form === 'object' && Boolean(form.repeat)"
            :submit="(draft, extra) => submit(editing!.item, draft, extra)"
            :remove="() => remove(editing!.item!)"
            :return-focus="returnFocus"
            @closed="editing = null"
        >
            <template v-if="$slots.form" #default="{ meta }"><slot name="form" :meta :event="(editing.item?.event as KoreCalendarEvent<Meta> | undefined) ?? null" /></template>
        </CalendarForm>
        <CalendarScope v-if="asking" :title="asking.title" :question="asking.question" :return-focus="asking.returnFocus" @choose="asking.choose" />
    </div>
</template>
