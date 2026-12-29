<script setup lang="ts">
/** La agenda: los días con algo, uno debajo de otro. */
import { useLinkTag } from '@kore-ui/vue';
import { TriangleAlert } from '@lucide/vue';
import { safeUrl } from '../color';
import { useCalendarContext } from '../composables/calendar-context';
import type { ListEntry, ListLayout } from '../layout/list';
import { startOfDay } from '../time/marker';

defineProps<{ layout: ListLayout; title: string; loading: boolean }>();
defineSlots<{ empty?(): unknown }>();

const calendar = useCalendarContext();
const { text } = calendar;
const linkTag = useLinkTag();

function timeOf({ item, part }: ListEntry): string {
    switch (part) {
        case 'single': return calendar.formatter.timeRange(item.start, item.end);
        case 'start': return calendar.formatter.timeRange(item.start, startOfDay(item.end));
        case 'end': return calendar.formatter.timeRange(startOfDay(item.end), item.end);
        default: return text('all_day');
    }
}
</script>

<template>
    <div class="kore-calendar-list overflow-hidden rounded-kore-lg border border-kore-border bg-kore-surface text-kore-fg shadow-kore-xs">
        <div v-if="!layout.days.length" role="status" class="px-4 py-10 text-center text-sm text-kore-muted-fg">
            <template v-if="loading">{{ text('loading') }}</template>
            <slot v-else name="empty">{{ text('no_events') }}</slot>
        </div>
        <ul v-else :aria-label="title">
            <li v-for="day in layout.days" :key="day.date" class="border-b border-kore-border last:border-b-0">
                <h3 :aria-current="day.isToday ? 'date' : undefined" class="bg-kore-muted/50 px-4 py-1.5 text-sm font-medium" :class="day.isToday && 'text-kore-primary-text'">
                    {{ calendar.formatter.heading(day.date, 'dayLong') }}
                </h3>
                <ul>
                    <li v-for="entry in day.entries" :key="entry.item.key" class="flex items-center gap-3 px-4 py-2 text-sm">
                        <span class="w-24 shrink-0 tabular-nums text-kore-muted-fg sm:w-36">{{ timeOf(entry) }}</span>
                        <span class="kore-calendar-dot size-2.5 shrink-0 rounded-full" :style="calendar.colorOf(entry.item)" aria-hidden="true" />
                        <component
                            :is="safeUrl(entry.item.event.url) ? linkTag(safeUrl(entry.item.event.url)) : calendar.isClickable(entry.item) ? 'button' : 'span'"
                            :href="safeUrl(entry.item.event.url)"
                            :data-kore-event="entry.item.key"
                            :data-kore-event-id="entry.item.event.id"
                            :type="!safeUrl(entry.item.event.url) && calendar.isClickable(entry.item) ? 'button' : undefined"
                            class="min-w-0 truncate text-start font-medium"
                            :class="(safeUrl(entry.item.event.url) || calendar.isClickable(entry.item)) && 'cursor-pointer rounded-kore-sm hover:underline kore-calendar-focus'"
                            @click="!safeUrl(entry.item.event.url) && calendar.isClickable(entry.item) && calendar.click(entry.item, $event)"
                        >
                            <component :is="calendar.eventSlot" v-if="calendar.eventSlot" :event="entry.item.event" :time="timeOf(entry)" look="list" />
                            <template v-else>{{ calendar.titleOf(entry.item) }}</template>
                        </component>
                        <template v-if="calendar.conflictLabel(entry.item)">
                            <TriangleAlert class="size-3.5 shrink-0 text-kore-destructive-text" aria-hidden="true" />
                            <span class="sr-only">{{ calendar.conflictLabel(entry.item) }}</span>
                        </template>
                    </li>
                </ul>
            </li>
        </ul>
    </div>
</template>
