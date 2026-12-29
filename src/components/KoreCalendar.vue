<script setup lang="ts" generic="Meta = unknown">
import { computed, getCurrentInstance, onMounted, provide, reactive, useSlots, watch, type Slot } from 'vue';
import { colorStyle } from '../color';
import { CALENDAR_CONTEXT, type CalendarContext, type KoreCalendarEventSlot } from '../composables/calendar-context';
import { useNow } from '../composables/now';
import { useCalendarSettings, type KoreCalendarSettings } from '../config';
import { readEvents, type CalendarItem, type KoreCalendarEvent } from '../data/events';
import { eventOrder } from '../data/order';
import { readResources, type KoreCalendarResource } from '../data/resources';
import { createFormatter } from '../format';
import { layoutList } from '../layout/list';
import { layoutMonth } from '../layout/month';
import { layoutTimeGrid } from '../layout/time-grid';
import { layoutTimeline } from '../layout/timeline';
import { replaceText } from '../text';
import { parseHours, parseTime, type KoreBusinessHours } from '../time/hours';
import { formatDate, MINUTE, parseMarker, startOfDay, type Marker } from '../time/marker';
import { KORE_CALENDAR_VIEWS, viewRange, type KoreCalendarView } from '../time/view';
import CalendarList from './CalendarList.vue';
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
    }>(),
    {
        events: () => [],
        resources: () => [],
        toolbar: true,
        // Sin esto, un booleano que no se pone sería `false` y taparía el ajuste de la aplicación.
        weekNumbers: undefined,
        fixedWeeks: undefined,
        showNonCurrentDates: undefined,
        slotEventOverlap: undefined,
        datesAboveResources: undefined,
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
    /** Al montar y cada vez que se ven otros días: es lo que hay que pedir. `end` no entra. */
    'range-change': [range: { view: KoreCalendarView; date: string; start: string; end: string }];
}>();

defineSlots<{
    event?(props: KoreCalendarEventSlot<Meta>): unknown;
    resource?(props: { resource: KoreCalendarResource; depth: number }): unknown;
    toolbar?(props: { title: string; view: KoreCalendarView; views: readonly KoreCalendarView[]; previous: () => void; today: () => void; next: () => void; setView: (view: KoreCalendarView) => void }): unknown;
    actions?(): unknown;
    empty?(): unknown;
}>();

const slots = useSlots();
const instance = getCurrentInstance();
const resolve = useCalendarSettings();
const resolved = computed(() => resolve(props));
const settings = computed(() => resolved.value.settings);
const formatter = computed(() => createFormatter(settings.value.locale, settings.value.formats));

const warn = (what: string, id: string | number, reason: string): void => {
    if (process.env.NODE_ENV !== 'production') console.warn(`[kore-calendar] ${what} «${id}»: ${reason}.`);
};

const items = computed(() => readEvents(
    props.events as readonly KoreCalendarEvent[],
    { timedSeconds: settings.value.defaultMinutes * MINUTE, allDayDays: settings.value.defaultAllDayDays },
    (event, reason) => warn('Evento', event.id, reason),
));
const byKey = computed(() => new Map(items.value.map((item) => [item.key, item])));
const backgrounds = computed(() => items.value.filter(({ display }) => display === 'background'));
const nodes = computed(() => readResources(props.resources, settings.value.locale, (resource, reason) => warn('Recurso', resource.id, reason)));
const resourceColors = computed(() => new Map(nodes.value.map(({ id, resource }) => [id, resource.color])));

const now = useNow(() => props);
const hours = computed(() => parseHours(props.businessHours));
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

const layout = computed(() => {
    const own = settings.value;
    const common = { compare: compare.value, strict: own.eventOrderStrict, hours: hours.value, nextDayThreshold: parseTime(own.nextDayThreshold) };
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
        return layoutTimeline(range.value, items.value, now.value, { ...common, resources: nodes.value, slotSeconds: minutes * MINUTE });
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
        maxStack: own.maxStack,
        overlap: own.slotEventOverlap,
        allDayMaxRows: own.allDayMaxRows,
    });
});

const setDate = (at: Marker): void => void (dateModel.value = formatDate(at));
const setView = (name: KoreCalendarView): void => void (viewModel.value = name);
const previous = (): void => setDate(range.value.previous);
const next = (): void => setDate(range.value.next);
const today = (): void => setDate(now.value);

const text: CalendarContext['text'] = (key, values = {}) => replaceText(resolved.value.messages[key], values);

const CONFLICT_TITLES = 3;
function conflictLabel(item: CalendarItem): string | null {
    if (!settings.value.highlightConflicts) return null;
    const titles = [...new Set((item.event.conflictsWith ?? []).flatMap((key) => byKey.value.get(key)?.event.title ?? []))];
    if (!titles.length) return null;
    const named = titles.slice(0, CONFLICT_TITLES).map((name) => text('event_quoted', { title: name })).join(', ');
    const more = titles.length - CONFLICT_TITLES;
    return text('conflict', { with: more > 0 ? text('conflict_more', { titles: named, count: more }) : named });
}

provide(CALENDAR_CONTEXT, reactive({
    settings,
    formatter,
    text,
    colorOf: (item: CalendarItem) => colorStyle(item.event.color ?? item.resourceIds.map((id) => resourceColors.value.get(id)).find(Boolean)),
    conflictLabel,
    get isClickable() {
        return Boolean(instance?.vnode.props?.onEventClick);
    },
    click: (item: CalendarItem, native: Event) => emit('event-click', item.event as KoreCalendarEvent<Meta>, native),
    eventSlot: computed(() => slots.event as Slot<KoreCalendarEventSlot> | undefined),
}) as unknown as CalendarContext);

const shown = computed(() => {
    const { active, date: day } = range.value;
    return { view: view.value, date: formatDate(day), start: formatDate(active.start), end: formatDate(active.end) };
});
onMounted(() => {
    const { mobileView } = settings.value;
    const isNarrow = typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
    if (isNarrow && mobileView && mobileView !== view.value && views.value.includes(mobileView)) setView(mobileView);
    else emit('range-change', shown.value);
});
watch(shown, (is, was) => {
    if (is.view !== was.view || is.date !== was.date || is.start !== was.start || is.end !== was.end) emit('range-change', is);
});

/** Re Pág y Av Pág cambian de periodo y la T vuelve a hoy, si no se está escribiendo. */
function onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as Element).closest('input, textarea, select, [contenteditable]')) return;
    const act = { PageUp: previous, PageDown: next, t: today, T: today }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
}

defineExpose({ previous, next, today });
</script>

<template>
    <div class="kore-calendar w-full space-y-3" :aria-busy="loading || undefined" @keydown="onKeydown">
        <template v-if="toolbar">
            <slot name="toolbar" :title :view :views :previous :today :next :set-view>
                <CalendarToolbar :title :view :views :loading @previous="previous" @today="today" @next="next" @view="setView">
                    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
                </CalendarToolbar>
            </slot>
        </template>
        <p v-if="truncated" role="status" class="text-sm text-kore-warning-text">{{ text('truncated') }}</p>
        <CalendarMonth v-if="layout.kind === 'month'" :layout :title :backgrounds />
        <CalendarList v-else-if="layout.kind === 'list'" :layout :title :loading>
            <template v-if="$slots.empty" #empty><slot name="empty" /></template>
        </CalendarList>
        <CalendarTimeline v-else-if="layout.kind === 'timeline'" :key="view" :layout :title :axis="range.render" :now :backgrounds>
            <template v-if="$slots.resource" #resource="scope"><slot name="resource" v-bind="scope" /></template>
        </CalendarTimeline>
        <CalendarTimeGrid v-else :layout :title :slot-min="slotSpan.min" :slot-max="slotSpan.max" :backgrounds />
    </div>
</template>
