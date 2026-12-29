<script setup lang="ts">
/** «+3 más»: el resto de los eventos de un día. */
import { KorePopover } from '@kore-ui/vue';
import { X } from '@lucide/vue';
import { computed } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import type { CalendarItem } from '../data/events';
import type { Marker } from '../time/marker';
import CalendarEvent from './CalendarEvent.vue';

const props = defineProps<{ date: Marker; count: number; items: readonly CalendarItem[] }>();

const calendar = useCalendarContext();
const { text } = calendar;
const day = computed(() => calendar.formatter.format(props.date, 'dayLong'));
</script>

<template>
    <KorePopover :aria-label="text('events_of', { date: day })" :width="224" :padding="false" class="w-full [&>div]:w-full">
        <template #trigger>
            <button
                type="button"
                :aria-label="text('more_label', { count, date: day })"
                class="kore-calendar-hit w-full truncate rounded-kore-sm px-1.5 text-start text-xs font-medium text-kore-muted-fg hover:bg-kore-muted hover:text-kore-fg kore-calendar-focus"
            ><span class="kore-calendar-more-long">{{ text('more', { count }) }}</span><span class="kore-calendar-more-short">+{{ count }}</span></button>
        </template>
        <template #default="{ close }">
            <div class="p-2">
                <div class="mb-1.5 flex items-center justify-between gap-2">
                    <span class="text-sm font-medium">{{ calendar.formatter.heading(date, 'dayLong') }}</span>
                    <button
                        type="button"
                        :aria-label="text('close')"
                        class="kore-calendar-target inline-flex items-center justify-center rounded-kore-sm p-0.5 text-kore-muted-fg hover:bg-kore-muted hover:text-kore-fg kore-calendar-focus"
                        @click="close"
                    ><X class="size-4" aria-hidden="true" /></button>
                </div>
                <ul class="space-y-1">
                    <li v-for="item in items" :key="item.key" class="[&>*]:min-h-(--kore-calendar-target-min) [&>*]:content-center pointer-coarse:[&>*]:min-h-(--kore-calendar-target-coarse)"><CalendarEvent fixed :item :look="item.allDay ? 'bar' : 'dot'" /></li>
                </ul>
            </div>
        </template>
    </KorePopover>
</template>
