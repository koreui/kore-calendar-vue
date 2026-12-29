<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import { useRovingCells } from '../composables/roving-cells';
import type { CalendarItem } from '../data/events';
import { backgroundsIn } from '../layout/background';
import type { MonthLayout } from '../layout/month';
import { laneAttrs, type Lane } from '../interaction/lanes';
import { DAY, type Marker } from '../time/marker';
import { daysFrom } from '../time/range';
import CalendarEvent from './CalendarEvent.vue';
import CalendarMore from './CalendarMore.vue';
import CalendarPreview from './CalendarPreview.vue';

const props = defineProps<{ layout: MonthLayout; title: string; backgrounds: readonly CalendarItem[] }>();

const calendar = useCalendarContext();
const { text, colorOf } = calendar;
const root = useTemplateRef('root');
const hasNumbers = computed(() => props.layout.weeks[0]?.weekNumber != null);
const template = computed(() => ({ gridTemplateColumns: `${hasNumbers.value ? '2.5rem ' : ''}repeat(${props.layout.columns}, minmax(0, 1fr))` }));
const laneOf = (date: Marker): Lane => ({ kind: 'day', ...daysFrom(date, 1), step: DAY, resource: null });
/** La hora de comer no tiñe el día: solo lo que lo cubre entero. */
const tintsOf = (date: Marker) => backgroundsIn(props.backgrounds, daysFrom(date, 1)).filter(({ size }) => size === 100);
const cells = computed(() => props.layout.weeks.flatMap((week) => week.cells));
const { active, onKeydown, onFocusin } = useRovingCells(root, () => ({
    total: cells.value.length,
    columns: props.layout.columns,
    home: Math.max(0, cells.value.findIndex((cell) => cell.isToday)),
}));
</script>

<!-- Las semanas y los días van por posición: al cambiar de mes, el foco se queda donde estaba. -->
<template>
    <div
        ref="root"
        role="table"
        :aria-label="title"
        class="kore-calendar-month w-full overflow-hidden rounded-kore-lg border border-kore-border bg-kore-surface text-kore-fg shadow-kore-xs"
        @keydown="onKeydown"
        @focusin="onFocusin"
    >
        <div role="rowgroup">
            <div role="row" class="grid border-b border-kore-border" :style="template">
                <div v-if="hasNumbers" role="columnheader" class="truncate px-1 py-2 text-center text-xs text-kore-muted-fg">{{ text('week') }}</div>
                <div v-for="(cell, c) in layout.weeks[0]?.cells" :key="c" role="columnheader" class="truncate px-1 py-2 text-center text-xs font-medium text-kore-muted-fg">
                    {{ calendar.formatter.format(cell.date, 'weekday') }}
                </div>
            </div>
        </div>
        <div role="rowgroup">
            <div v-for="(week, r) in layout.weeks" :key="r" role="row" class="grid min-h-24 border-b border-kore-border last:border-b-0" :style="template">
                <div v-if="hasNumbers" role="rowheader" class="px-1 pt-1.5 text-center text-xs tabular-nums text-kore-muted-fg">
                    <span class="sr-only">{{ text('week_number', { number: week.weekNumber! }) }}</span>
                    <span aria-hidden="true">{{ week.weekNumber }}</span>
                </div>
                <div
                    v-for="(cell, c) in week.cells"
                    :key="c"
                    role="cell"
                    v-bind="calendar.isInteractive && !cell.isDisabled ? laneAttrs(laneOf(cell.date)) : {}"
                    :aria-current="cell.isToday ? 'date' : undefined"
                    class="relative flex min-w-0 flex-col gap-0.5 border-kore-border pb-1"
                    :class="[
                        (c > 0 || hasNumbers) && 'border-s',
                        cell.isToday ? 'kore-calendar-day-today' : cell.isDisabled ? 'bg-kore-muted/40' : cell.isOther && 'kore-calendar-day-other',
                    ]"
                >
                    <div v-if="cell.isClosed" aria-hidden="true" class="kore-calendar-non-business kore-calendar-non-business-day" />
                    <template v-if="!cell.isDisabled">
                        <div v-for="{ key, item } in tintsOf(cell.date)" :key class="kore-calendar-background inset-0" :style="colorOf(item)">
                            <span class="sr-only">{{ calendar.titleOf(item) }}</span>
                        </div>
                    </template>
                    <div
                        :data-kore-calendar-cell="r * layout.columns + c"
                        :data-kore-calendar-day="cell.date"
                        :tabindex="r * layout.columns + c === active ? 0 : -1"
                        :aria-describedby="calendar.isCreatable && !cell.isDisabled ? calendar.createHelpId : undefined"
                        class="kore-calendar-hit flex justify-end px-1.5 pt-1 text-xs kore-calendar-focus"
                    >
                        <span class="sr-only">{{ calendar.formatter.format(cell.date, 'dayLong') }}</span>
                        <span
                            aria-hidden="true"
                            class="grid size-6 place-items-center rounded-full tabular-nums"
                            :class="cell.isToday ? 'bg-kore-primary font-semibold text-kore-primary-fg' : cell.isOther && 'kore-calendar-other-number'"
                        >{{ calendar.formatter.format(cell.date, 'dayNumber') }}</span>
                    </div>
                    <CalendarPreview v-if="calendar.isInteractive && !cell.isDisabled" :lane="laneOf(cell.date)" />
                    <template v-if="!cell.isDisabled">
                        <ul class="kore-calendar-month-events" :style="{ '--kc-rows': week.rowCount }">
                            <template v-for="slice in week.slices" :key="slice.key">
                                <li v-if="slice.start === c" class="kore-calendar-month-slot z-10" :style="{ '--kc-row': slice.row, '--kc-span': slice.end - slice.start }">
                                    <CalendarEvent :item="slice.item" :look="slice.look" :is-start="slice.isStart" :is-end="slice.isEnd" class="h-full" />
                                </li>
                            </template>
                        </ul>
                        <CalendarMore v-if="cell.hidden.length" :date="cell.date" :count="cell.hidden.length" :items="cell.all" />
                    </template>
                </div>
            </div>
        </div>
    </div>
</template>
