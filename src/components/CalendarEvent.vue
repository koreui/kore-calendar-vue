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
    /** Solo para verlo o abrirlo: en un panel no se puede arrastrar. */
    fixed?: boolean;
}>(), { look: 'bar', isStart: true, isEnd: true });

const calendar = useCalendarContext();
const linkTag = useLinkTag();

const start = computed(() => calendar.formatter.time(props.item.start));
const time = computed(() => (props.item.allDay ? '' : calendar.formatter.timeRange(props.item.start, props.item.end)));
const conflict = computed(() => calendar.conflictLabel(props.item));
const href = computed(() => safeUrl(props.item.event.url));
const isClickable = computed(() => calendar.isClickable(props.item) && !href.value);
const isMovable = computed(() => !props.fixed && calendar.canMove(props.item));
const isResizable = computed(() => !props.fixed && props.look !== 'dot' && calendar.canResize(props.item));
/** Con el teclado se agarra también el que solo se puede estirar. */
const isGrabbable = computed(() => isMovable.value || (!props.fixed && calendar.canResize(props.item)));
const isButton = computed(() => isClickable.value || (isGrabbable.value && !href.value));

function onKeydown(event: KeyboardEvent): void {
    // En uno que se puede cambiar, Espacio lo agarra.
    if (!isClickable.value || (event.key === ' ' && isGrabbable.value) || event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    if (!event.repeat) calendar.click(props.item, event);
    event.preventDefault();
}
</script>

<template>
    <component
        :is="href ? linkTag(href) : 'div'"
        :href
        :role="isButton ? 'button' : undefined"
        :tabindex="isButton ? 0 : undefined"
        :aria-describedby="isGrabbable ? calendar.helpId : undefined"
        :aria-busy="calendar.isSaving(item.key) || undefined"
        :draggable="href && isGrabbable ? false : undefined"
        :data-kore-event="item.key"
        :data-kore-event-id="item.event.id"
        :data-movable="isMovable ? '' : undefined"
        :data-held="calendar.heldKey === item.key ? '' : undefined"
        :data-continues-before="isStart ? undefined : ''"
        :data-continues-after="isEnd ? undefined : ''"
        :style="calendar.colorOf(item)"
        class="block min-w-0 overflow-hidden rounded-kore-sm text-xs leading-tight"
        :class="[
            look === 'dot' ? 'kore-calendar-event-dot flex items-center gap-1.5 px-1 py-0.5 text-kore-fg hover:bg-kore-muted kore-calendar-focus' : 'kore-calendar-event px-1.5 py-0.5',
            look === 'timed' && 'h-full',
            (conflict || isResizable) && 'relative',
            conflict && 'kore-calendar-conflict pe-4',
            isMovable ? 'cursor-grab' : isClickable && 'cursor-pointer',
        ]"
        @click="isClickable && calendar.click(item, $event)"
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
        <template v-if="isResizable">
            <span v-if="isStart" data-kore-resize="start" aria-hidden="true" class="kore-calendar-resize kore-calendar-resize-start absolute" :class="look === 'timed' ? 'kore-calendar-resize-y inset-x-0 top-0 cursor-ns-resize' : 'kore-calendar-resize-x inset-y-0 start-0 cursor-ew-resize'" />
            <span v-if="isEnd" data-kore-resize="end" aria-hidden="true" class="kore-calendar-resize absolute" :class="look === 'timed' ? 'kore-calendar-resize-y inset-x-0 bottom-0 cursor-ns-resize' : 'kore-calendar-resize-x inset-y-0 end-0 cursor-ew-resize'" />
        </template>
    </component>
</template>
