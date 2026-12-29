<script setup lang="ts">
/** Un evento, en cualquiera de las vistas. */
import { useLinkTag } from '@kore-ui/vue';
import { TriangleAlert } from '@lucide/vue';
import { computed } from 'vue';
import { safeUrl } from '../color';
import { useCalendarContext, type EventLook } from '../composables/calendar-context';
import type { CalendarItem } from '../data/events';

const props = withDefaults(defineProps<{
    item: CalendarItem;
    look?: Exclude<EventLook, 'list'>;
    isStart?: boolean;
    isEnd?: boolean;
    /** En una sola línea. */
    short?: boolean;
}>(), { look: 'bar', isStart: true, isEnd: true });

const calendar = useCalendarContext();
const linkTag = useLinkTag();

const start = computed(() => calendar.formatter.time(props.item.start));
const time = computed(() => (props.item.allDay ? '' : calendar.formatter.timeRange(props.item.start, props.item.end)));
const conflict = computed(() => calendar.conflictLabel(props.item));
const href = computed(() => safeUrl(props.item.event.url));
const isButton = computed(() => calendar.isClickable && !href.value);

function onKeydown(event: KeyboardEvent): void {
    if (!isButton.value || event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    if (!event.repeat) calendar.click(props.item, event);
}
</script>

<template>
    <component
        :is="href ? linkTag(href) : 'div'"
        :href
        :role="isButton ? 'button' : undefined"
        :tabindex="isButton ? 0 : undefined"
        :data-kore-event="item.key"
        :data-continues-before="isStart ? undefined : ''"
        :data-continues-after="isEnd ? undefined : ''"
        :style="calendar.colorOf(item)"
        class="block min-w-0 overflow-hidden rounded-kore-sm text-xs leading-tight"
        :class="[
            look === 'dot' ? 'kore-calendar-event-dot flex items-center gap-1.5 px-1 py-0.5 text-kore-fg hover:bg-kore-muted kore-calendar-focus' : 'kore-calendar-event px-1.5 py-0.5',
            look === 'timed' && 'h-full',
            conflict && 'relative kore-calendar-conflict pe-4',
            isButton && 'cursor-pointer',
        ]"
        @click="isButton && calendar.click(item, $event)"
        @keydown="onKeydown"
    >
        <component :is="calendar.eventSlot" v-if="calendar.eventSlot" :event="item.event" :time :look />
        <template v-else-if="look === 'dot'">
            <span class="kore-calendar-dot size-2 shrink-0 rounded-full" aria-hidden="true" />
            <span class="kore-calendar-event-time shrink-0 tabular-nums text-kore-muted-fg">{{ start }}</span>{{ ' ' }}<span class="kore-calendar-event-title truncate font-medium">{{ item.event.title }}</span>
        </template>
        <template v-else-if="look === 'timed'">
            <span class="block font-medium" :class="short && 'truncate'">
                <template v-if="short && isStart"><span class="font-normal tabular-nums">{{ start }}</span>{{ ' ' }}</template>{{ item.event.title }}
            </span>
            <span v-if="!short" class="block tabular-nums opacity-80">{{ time }}</span>
        </template>
        <span v-else class="block truncate">
            <template v-if="time && isStart"><span class="kore-calendar-event-time tabular-nums">{{ start }}</span>{{ ' ' }}</template><span class="kore-calendar-event-title font-medium">{{ item.event.title }}</span>
        </span>
        <template v-if="conflict">
            <TriangleAlert class="absolute end-0.5 top-0.5 size-3 text-kore-destructive-text" aria-hidden="true" />
            <span class="sr-only">{{ conflict }}</span>
        </template>
    </component>
</template>
