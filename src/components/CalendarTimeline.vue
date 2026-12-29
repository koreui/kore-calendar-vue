<script setup lang="ts">
/** El cronograma: un recurso por fila y el tiempo de lado. */
import { ChevronDown } from '@lucide/vue';
import { computed, onBeforeUnmount, onMounted, shallowReactive, shallowRef, useTemplateRef } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import { useInitialScroll } from '../composables/initial-scroll';
import { isRtl } from '../composables/roving-cells';
import { useRowWindow } from '../composables/row-window';
import type { CalendarItem } from '../data/events';
import type { KoreCalendarResource } from '../data/resources';
import { backgroundsIn } from '../layout/background';
import { laneAttrs, type Lane } from '../interaction/lanes';
import type { TimelineLayout, TimelineRow } from '../layout/timeline';
import { parseTime } from '../time/hours';
import { DAY, startOfDay, type Marker } from '../time/marker';
import type { DateRange } from '../time/range';
import CalendarEvent from './CalendarEvent.vue';
import CalendarPreview from './CalendarPreview.vue';

const props = defineProps<{ layout: TimelineLayout; title: string; axis: DateRange; now: Marker; backgrounds: readonly CalendarItem[] }>();
defineSlots<{ resource?(props: { resource: KoreCalendarResource; depth: number }): unknown }>();

const calendar = useCalendarContext();
/** Sin recursos, la única fila es la del calendario entero. */
const nameOf = (row: TimelineRow & { type: 'resource' }): string => row.resource?.resource.title ?? (row.key === 'none' ? calendar.text('form_no_resource') : props.title);
const { text, colorOf } = calendar;
const root = useTemplateRef('root');
const lane = useTemplateRef('lane');
const corner = useTemplateRef('corner');

const isByDay = computed(() => props.layout.slotSeconds >= DAY);
/** En uno por días se mueve por días: media hora serían un par de píxeles. */
const laneOf = (row: TimelineRow): Lane => ({ kind: 'timeline', ...props.axis, step: isByDay.value ? DAY : calendar.snap, resource: row.type === 'group' ? null : row.resource?.id ?? null });
const template = { gridTemplateColumns: 'var(--kc-resource-col) minmax(0, 1fr)' };
const slotLabels = computed(() => props.layout.slots.map(({ at, isDayStart }) =>
    isByDay.value || (isDayStart && props.axis.end - props.axis.start > DAY) ? calendar.formatter.format(at, 'dayHeader') : calendar.formatter.time(at)));
/** Una ranura mide al menos lo que su rótulo: `10:00 p.m.` no cabe donde cabe `22:00`. */
const width = computed(() => {
    const letters = Math.max(0, ...slotLabels.value.map((label) => label.length));
    return { minWidth: `calc(var(--kc-resource-col) + ${props.layout.slots.length} * max(var(--kore-calendar-timeline-slot-min), ${(letters * 0.41 + 0.75).toFixed(2)}rem))` };
});

const collapsed = shallowReactive(new Set<string>());
const toggle = (key: string): void => void (collapsed.delete(key) || collapsed.add(key));
const rows = computed(() => {
    let isHidden = false;
    return props.layout.rows.filter((row) => {
        if (row.type === 'group') isHidden = collapsed.has(row.key);
        return row.type === 'group' || !isHidden;
    });
});

/** Lo que mide cada cosa, en píxeles: los tokens van en rem y se pueden cambiar. */
const sizes = shallowRef({ row: 40, group: 40, event: 24 });
const probes = useTemplateRef('probes');
const measureSizes = (): void => {
    const [row, group, event] = [...probes.value?.children ?? []].map((el) => el.getBoundingClientRect().height);
    // Sin alto, está oculto: ya se medirá al enseñarlo.
    if (row && group && event) sizes.value = { row, group, event };
};
let observer: ResizeObserver | undefined;
onMounted(() => {
    measureSizes();
    if (typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(measureSizes);
    for (const probe of probes.value?.children ?? []) observer.observe(probe);
});
onBeforeUnmount(() => observer?.disconnect());
const heightOf = (row: TimelineRow): number =>
    row.type === 'group' ? sizes.value.group : Math.max(sizes.value.row, props.layout.track(row).levels * (sizes.value.event + 2) + 6);
const heights = computed(() => (rows.value.length > calendar.settings.virtualizeAfter ? rows.value.map(heightOf) : rows.value.map(() => 0)));
/** Si se quitara la fila de la que se ha cogido algo, se perderían el foco y el dedo. */
const heldRow = computed(() => {
    const held = calendar.heldLane;
    return held?.kind === 'timeline' ? rows.value.findIndex((row) => row.type !== 'group' && (row.resource?.id ?? null) === held.resource) : -1;
});
const { isActive, shown, rest, onScroll } = useRowWindow(root, () => heights.value, () => calendar.settings.virtualizeAfter, () => heldRow.value);
const visible = computed(() => shown.value.map(({ index, gap }) => {
    const row = rows.value[index]!;
    return { row, index, gap, track: row.type === 'group' ? null : props.layout.track(row) };
}));
defineExpose({
    /** Los recursos de las filas que se ven, en orden. Los de un grupo plegado, no. */
    resourceIds: computed(() => rows.value.flatMap((row) => (row.type === 'group' ? [] : [row.resource?.id ?? null]))),
});

useInitialScroll(root, (el) => {
    // Uno por días empieza por el principio, salvo que hoy quede fuera de la vista.
    const start = isByDay.value ? 0 : (parseTime(calendar.settings.scrollTime) / (props.axis.end - props.axis.start)) * 100;
    const at = Math.max(0, (props.layout.now ?? start) - 2);
    const width = (lane.value?.offsetWidth ?? 0);
    const target = (width * at) / 100;
    if (isByDay.value && target < el.clientWidth - (corner.value?.offsetWidth ?? 0)) return;
    el.scrollLeft = isRtl(el) ? -target : target;
});

/** Por días, la hora de comer sería una raya en cada uno: solo tiñen los días que cubren enteros. */
const bandsOf = (row: TimelineRow & { type: 'resource' }) =>
    backgroundsIn(props.backgrounds, props.axis, row.resource?.id ?? (row.key === 'none' ? '' : undefined)).filter(({ item }) => !isByDay.value || item.end - item.start >= DAY);
</script>

<template>
    <div
        ref="root"
        role="table"
        :aria-label="title"
        :aria-rowcount="isActive ? rows.length + 1 : undefined"
        class="kore-calendar-timeline kore-calendar-scroll relative w-full max-h-(--kore-calendar-max-height) overflow-auto rounded-kore-lg border border-kore-border bg-kore-surface text-kore-fg shadow-kore-xs"
        :style="{ '--kc-slots': layout.slots.length }"
        @scroll.passive="onScroll"
    >
        <div ref="probes" aria-hidden="true" class="invisible absolute w-0 overflow-hidden">
            <div class="h-(--kore-calendar-timeline-row-min)" />
            <div class="h-(--kore-calendar-timeline-group-height)" />
            <div class="h-(--kore-calendar-event-height)" />
        </div>
        <!-- Cabecera y filas, en la misma caja: cada hora queda encima de lo suyo. -->
        <div :style="width">
            <div data-kore-head role="rowgroup" class="sticky top-0 z-30 bg-kore-surface">
                <div role="row" class="grid border-b border-kore-border" :style="template">
                    <div ref="corner" data-kore-gutter role="columnheader" class="sticky start-0 z-10 truncate border-e border-kore-border bg-kore-surface px-3 py-2 text-xs font-medium text-kore-muted-fg">{{ text('resources') }}</div>
                    <div ref="lane" class="grid" :style="{ gridTemplateColumns: `repeat(${layout.slots.length}, minmax(0, 1fr))` }">
                        <div
                            v-for="(slot, i) in layout.slots"
                            :key="i"
                            role="columnheader"
                            class="truncate border-s border-kore-border px-1.5 py-2 text-xs tabular-nums"
                            :class="[
                                slot.isDayStart && !isByDay ? 'font-medium text-kore-fg' : 'text-kore-muted-fg',
                                isByDay && startOfDay(slot.at) === startOfDay(now) && 'kore-calendar-day-today',
                            ]"
                        >{{ slotLabels[i] }}</div>
                    </div>
                </div>
            </div>
            <div role="rowgroup">
                <template v-for="{ row, index, gap, track } in visible" :key="row.key">
                    <div v-if="gap > 0" aria-hidden="true" :style="{ height: `${gap}px` }" />
                    <div v-if="row.type === 'group'" role="row" :aria-rowindex="isActive ? index + 2 : undefined" class="kore-calendar-timeline-group grid border-b border-kore-border bg-kore-muted/40" :style="template">
                        <div role="rowheader" class="sticky start-0 z-[26] flex items-center bg-kore-muted px-2">
                            <button
                                type="button"
                                :aria-expanded="!collapsed.has(row.key)"
                                :aria-label="text('toggle_group', { group: row.label || text('form_no_resource') })"
                                class="kore-calendar-target flex max-w-full items-center gap-1.5 rounded-kore-sm px-1 text-xs font-semibold kore-calendar-focus"
                                @click="toggle(row.key)"
                            >
                                <ChevronDown class="size-3.5 shrink-0 transition-transform motion-reduce:transition-none" :class="collapsed.has(row.key) && '-rotate-90 rtl:rotate-90'" aria-hidden="true" />
                                <span class="min-w-0 truncate" :title="row.label">{{ row.label || '—' }}</span>
                                <span class="shrink-0 font-normal text-kore-muted-fg">{{ row.count }}</span>
                            </button>
                        </div>
                        <div role="cell" aria-hidden="true" />
                    </div>
                    <div v-else role="row" :aria-rowindex="isActive ? index + 2 : undefined" class="kore-calendar-timeline-row grid border-b border-kore-border" :style="[template, { '--kc-levels': track!.levels }]">
                        <div
                            data-kore-gutter
                            role="rowheader"
                            class="sticky start-0 z-[26] flex min-w-0 items-center overflow-hidden border-e border-kore-border bg-kore-surface pe-2 text-sm"
                            :style="{ paddingInlineStart: `${0.75 + (row.resource?.depth ?? 0)}rem` }"
                        >
                            <slot v-if="row.resource && $slots.resource" name="resource" :resource="row.resource.resource" :depth="row.resource.depth" />
                            <template v-else>
                                <span v-if="row.resource && calendar.resourceColor(row.resource.resource)" class="kore-calendar-dot me-2 size-2 shrink-0 rounded-full" :style="calendar.resourceColor(row.resource!.resource)" aria-hidden="true" />
                                <span class="min-w-0 truncate" :class="row.key === 'none' && 'text-kore-muted-fg'" :title="nameOf(row)">{{ nameOf(row) }}</span>
                            </template>
                        </div>
                        <div role="cell" v-bind="calendar.isInteractive ? laneAttrs(laneOf(row)) : {}" class="kore-calendar-timeline-lane relative">
                            <div v-for="closed in track!.closed" :key="closed.left" aria-hidden="true" class="kore-calendar-non-business kore-calendar-non-business-h" :style="{ '--kc-left': closed.left, '--kc-width': closed.width }" />
                            <div
                                v-for="band in bandsOf(row)"
                                :key="band.key"
                                class="kore-calendar-background kore-calendar-background-h inset-y-0 text-xs text-kore-muted-fg"
                                :style="[{ insetInlineStart: `${band.from}%`, width: `${band.size}%` }, colorOf(band.item)]"
                            ><span class="block truncate px-1.5">{{ calendar.titleOf(band.item) }}</span></div>
                            <!-- Por días los eventos no van a su hora: la línea va detrás, para no tachar los nombres. -->
                            <div v-if="calendar.settings.nowIndicator && layout.now !== null" class="kore-calendar-now-vertical" :style="{ '--kc-left': layout.now, zIndex: isByDay ? 0 : undefined }" aria-hidden="true" />
                            <ul class="absolute inset-0">
                                <li v-for="event in track!.events" :key="event.key" class="kore-calendar-timeline-slot" :style="{ '--kc-left': event.left, '--kc-width': event.width, '--kc-level': event.level }">
                                    <CalendarEvent :item="event.item" :is-start="event.isStart" :is-end="event.isEnd" :bar="event.bar" :dated="axis.end - axis.start > DAY" class="h-full" />
                                </li>
                            </ul>
                            <CalendarPreview v-if="calendar.isInteractive" :lane="laneOf(row)" />
                        </div>
                    </div>
                </template>
                <div v-if="rest > 0" aria-hidden="true" :style="{ height: `${rest}px` }" />
            </div>
        </div>
    </div>
</template>
