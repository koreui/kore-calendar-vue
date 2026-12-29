<script setup lang="ts">
/** Días, o días por recurso, con las horas de arriba abajo. */
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import { useInitialScroll } from '../composables/initial-scroll';
import { useRovingCells } from '../composables/roving-cells';
import type { CalendarItem } from '../data/events';
import { backgroundsIn } from '../layout/background';
import { laneAttrs, type Lane } from '../interaction/lanes';
import type { TimeGridColumn, TimeGridLayout } from '../layout/time-grid';
import { parseTime } from '../time/hours';
import { DAY, HOUR } from '../time/marker';
import { daysFrom } from '../time/range';
import CalendarEvent from './CalendarEvent.vue';
import CalendarMore from './CalendarMore.vue';
import CalendarPreview from './CalendarPreview.vue';

const props = defineProps<{ layout: TimeGridLayout; title: string; slotMin: number; slotMax: number; backgrounds: readonly CalendarItem[] }>();

const calendar = useCalendarContext();
const { text, colorOf } = calendar;
const root = useTemplateRef('root');
const body = useTemplateRef('body');
const head = useTemplateRef('head');
/** Lo que tapa la cabecera: el nombre de un evento largo se queda justo debajo. */
const headHeight = shallowRef(0);
let observer: ResizeObserver | undefined;
onMounted(() => {
    const measure = (): void => void (headHeight.value = head.value?.offsetHeight ?? 0);
    measure();
    if (typeof ResizeObserver === 'undefined' || !head.value) return;
    observer = new ResizeObserver(measure);
    observer.observe(head.value);
});
onBeforeUnmount(() => observer?.disconnect());

const columns = computed(() => props.layout.columns);
const lanes = computed(() => columns.value.map(({ date, resource }): { day: Lane; time: Lane } => ({
    day: { kind: 'allday', ...daysFrom(date, 1), step: DAY, resource: resource?.id ?? null },
    time: { kind: 'time', start: date + props.slotMin, end: date + props.slotMax, step: calendar.snap, resource: resource?.id ?? null },
})));
const template = computed(() => ({ gridTemplateColumns: `4rem repeat(${columns.value.length}, minmax(0, 1fr))` }));
const hasResources = computed(() => columns.value.some(({ resource }) => resource));
/** Con una sola fecha, teñir hoy pintaría la rejilla entera y no distinguiría nada. */
const isSingleDay = computed(() => new Set(columns.value.map(({ date }) => date)).size === 1);

/** Las columnas seguidas de la misma fecha, o del mismo recurso. */
const groups = computed(() => {
    const list: { key: string; span: number; column: TimeGridColumn }[] = [];
    for (const column of hasResources.value ? columns.value : []) {
        const key = calendar.settings.datesAboveResources ? `d${column.date}` : `r${column.resource?.id}`;
        const last = list.at(-1);
        if (last?.key === key) last.span++;
        else list.push({ key, span: 1, column });
    }
    return list;
});
const resourceTitle = ({ resource }: TimeGridColumn): string => resource?.resource.title ?? text('form_no_resource');
const labelOf = (column: TimeGridColumn): string =>
    hasResources.value && calendar.settings.datesAboveResources ? resourceTitle(column) : calendar.formatter.format(column.date, 'dayHeader');

/** Cada cuántas ranuras cae una hora en punto, y cuántas hay antes de la primera. */
const hourLines = computed(() => {
    const step = props.layout.slots.length > 1 ? props.layout.slots[1]!.time - props.layout.slots[0]!.time : HOUR;
    let [a, b] = [HOUR, step];
    while (b) [a, b] = [b, a % b];
    const every = HOUR / a;
    const offset = props.layout.slots.slice(0, every).findIndex(({ time }) => time % HOUR === 0);
    return { '--kc-slots': props.layout.slots.length, '--kc-hour': every, '--kc-hour-offset': Math.max(0, offset) / every };
});

const { active, onKeydown, onFocusin } = useRovingCells(root, () => ({
    total: columns.value.length,
    columns: columns.value.length,
    home: Math.max(0, columns.value.findIndex((column) => column.isToday)),
}));

/** La primera ranura de cada hora: si se empieza a las 8:15, son las 8:15, las 9:15… */
const startsHour = (i: number): boolean => {
    const { slots } = props.layout;
    return i === 0 || Math.floor(slots[i]!.time / HOUR) !== Math.floor(slots[i - 1]!.time / HOUR);
};

useInitialScroll(root, (el) => {
    const now = columns.value.find((column) => column.now !== null)?.now;
    const axis = props.slotMax - props.slotMin;
    const target = now == null ? (parseTime(calendar.settings.scrollTime) - props.slotMin) / axis : now / 100 - HOUR / axis;
    // Unos píxeles antes, para que la cabecera no corte la primera hora.
    el.scrollTop = Math.max(0, target) * (body.value?.offsetHeight ?? 0) - 8;
});
</script>

<template>
    <div
        ref="root"
        role="table"
        :aria-label="title"
        class="kore-calendar-time-grid kore-calendar-scroll w-full contain-inline-size max-h-(--kore-calendar-max-height) overflow-auto rounded-kore-lg border border-kore-border bg-kore-surface text-kore-fg shadow-kore-xs"
        :class="isSingleDay && 'kore-calendar-single-day'"
        :style="{ '--kc-min': `calc(4rem + ${columns.length} * var(--kore-calendar-column-min))`, '--kc-head': `${headHeight}px`, ...hourLines }"
        @keydown="onKeydown"
        @focusin="onFocusin"
    >
        <!-- Cabecera y cuerpo, en la misma caja: si cada una midiera lo suyo, un nombre largo las descuadraría. -->
        <div class="min-w-(--kc-min)">
            <div ref="head" data-kore-head class="sticky top-0 z-30 bg-kore-surface">
                <div role="rowgroup" class="border-b border-kore-border">
                    <div v-if="hasResources" role="row" class="grid" :style="template">
                        <div role="columnheader" aria-hidden="true" class="sticky start-0 z-[26] bg-kore-surface" />
                        <div
                            v-for="group in groups"
                            :key="group.key"
                            role="columnheader"
                            class="flex min-w-0 border-s border-kore-border px-2 py-1.5 text-sm font-medium"
                            :class="group.span === 1 && 'justify-center'"
                            :style="{ gridColumn: `span ${group.span}` }"
                        >
                            <span
                                class="kore-calendar-sticky-label"
                                :class="group.span === 1 ? 'line-clamp-2 break-words text-center' : 'truncate'"
                                :title="calendar.settings.datesAboveResources ? undefined : resourceTitle(group.column)"
                            >{{ calendar.settings.datesAboveResources ? calendar.formatter.format(group.column.date, 'dayHeader') : resourceTitle(group.column) }}</span>
                        </div>
                    </div>
                    <div role="row" class="grid" :style="template">
                        <div role="columnheader" aria-hidden="true" class="sticky start-0 z-[26] bg-kore-surface" />
                        <div
                            v-for="(column, i) in columns"
                            :key="i"
                            role="columnheader"
                            :data-kore-calendar-cell="i"
                            :data-kore-calendar-day="column.date"
                            :tabindex="i === active ? 0 : -1"
                            :aria-current="column.isToday ? 'date' : undefined"
                            :aria-describedby="calendar.isCreatable ? calendar.createHelpId : undefined"
                            class="kore-calendar-hit truncate border-s border-kore-border px-2 py-1.5 text-center text-xs kore-calendar-focus"
                            :class="column.isToday ? 'font-semibold text-kore-primary-text' : 'text-kore-muted-fg'"
                        >
                            <span class="sr-only">{{ calendar.formatter.format(column.date, 'dayLong') }}{{ hasResources ? `, ${resourceTitle(column)}` : '' }}</span>
                            <span aria-hidden="true">{{ labelOf(column) }}</span>
                        </div>
                    </div>
                </div>
                <div role="rowgroup" class="border-b border-kore-border">
                    <div role="row" class="grid" :style="template">
                        <div role="rowheader" class="sticky start-0 z-[26] whitespace-nowrap bg-kore-surface px-1 py-1 text-end text-[10px] leading-tight text-kore-muted-fg">{{ text('all_day') }}</div>
                        <div
                            v-for="(column, i) in columns"
                            :key="i"
                            role="cell"
                            v-bind="calendar.isInteractive ? laneAttrs(lanes[i]!.day) : {}"
                            :data-kore-lane-cell="calendar.isCreatable ? i : undefined"
                            class="relative min-w-0 border-s border-kore-border py-0.5"
                            :class="column.isToday && 'kore-calendar-day-today'"
                        >
                            <ul class="kore-calendar-month-events" :style="{ '--kc-rows': layout.allDay.rowCount }">
                                <template v-for="slice in layout.allDay.slices" :key="slice.key">
                                    <li v-if="slice.start === i" class="kore-calendar-month-slot z-10" :style="{ '--kc-row': slice.row, '--kc-span': slice.end - slice.start }">
                                        <CalendarEvent :item="slice.item" :is-start="slice.isStart" :is-end="slice.isEnd" class="h-full" />
                                    </li>
                                </template>
                            </ul>
                            <CalendarPreview v-if="calendar.isInteractive" :lane="lanes[i]!.day" />
                            <CalendarMore v-if="layout.allDay.cells[i]?.hidden.length" :date="column.date" :count="layout.allDay.cells[i]!.hidden.length" :items="layout.allDay.cells[i]!.all" />
                        </div>
                    </div>
                </div>
            </div>
            <div ref="body" role="rowgroup">
                <div role="row" class="grid" :style="template">
                    <div data-kore-gutter role="rowheader" aria-hidden="true" class="sticky start-0 z-[26] bg-kore-surface">
                        <div v-for="(slot, i) in layout.slots" :key="slot.time" class="h-(--kore-calendar-slot-height) pe-2 text-end text-[11px] leading-none tabular-nums text-kore-muted-fg">
                            <span v-if="startsHour(i)" class="relative" :class="i > 0 ? '-top-1.5' : 'top-0.5'">{{ calendar.formatter.time(slot.time) }}</span>
                        </div>
                    </div>
                    <div v-for="(column, i) in columns" :key="i" role="cell" v-bind="calendar.isInteractive ? laneAttrs(lanes[i]!.time) : {}" class="relative border-s border-kore-border" :class="column.isToday && 'kore-calendar-day-today'">
                        <div aria-hidden="true" class="kore-calendar-slots" />
                        <div v-for="closed in column.closed" :key="closed.top" aria-hidden="true" class="kore-calendar-non-business kore-calendar-non-business-v" :style="{ '--kc-top': closed.top, '--kc-height': closed.height }" />
                        <div
                            v-for="band in backgroundsIn(backgrounds, { start: column.date + slotMin, end: column.date + slotMax }, column.resource?.id ?? (hasResources ? '' : undefined))"
                            :key="band.key"
                            class="kore-calendar-background inset-x-0 overflow-hidden px-1.5 py-0.5 text-xs text-kore-muted-fg"
                            :style="[{ top: `${band.from}%`, height: `${band.size}%` }, colorOf(band.item)]"
                        >{{ calendar.titleOf(band.item) }}</div>
                        <ul class="absolute inset-0 isolate mx-0.5">
                            <li
                                v-for="event in column.events"
                                :key="event.key"
                                class="kore-calendar-timed"
                                :data-margin-end="event.isCovered ? '' : undefined"
                                :style="{ '--kc-top': event.top, '--kc-height': event.height, '--kc-left': event.left, '--kc-right': event.right, '--kc-z': event.depth + 1 }"
                            >
                                <CalendarEvent :item="event.item" look="timed" :short="event.isShort" :is-start="event.isStart" :is-end="event.isEnd" />
                            </li>
                            <li v-for="more in column.more" :key="more.key" class="kore-calendar-timed" :style="{ '--kc-top': more.top, '--kc-height': more.height, '--kc-left': 70, '--kc-right': 0, '--kc-z': 20 }">
                                <CalendarMore :date="column.date" :count="more.items.length" :items="more.items" />
                            </li>
                        </ul>
                        <CalendarPreview v-if="calendar.isInteractive" :lane="lanes[i]!.time" />
                        <div v-if="calendar.settings.nowIndicator && column.now !== null" class="kore-calendar-now" :style="{ '--kc-top': column.now }" aria-hidden="true" />
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>
