<script setup lang="ts">
/** El trozo de lo que se arrastra que cae en un carril. Aparte, para que moverlo no repinte la vista entera. */
import { computed } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import { pieceIn, type Lane } from '../interaction/lanes';

const props = defineProps<{ lane: Lane }>();

const calendar = useCalendarContext();
const piece = computed(() => calendar.preview && pieceIn(props.lane, calendar.preview));
const style = computed(() => {
    const { kind } = props.lane;
    const { from, size } = piece.value!;
    if (kind === 'time') return { top: `${from}%`, height: `${size}%`, insetInline: '2px' };
    if (kind === 'timeline') return { insetInlineStart: `${from}%`, width: `${size}%`, insetBlock: '2px' };
    return { inset: '0' };
});
</script>

<template>
    <div v-if="piece" aria-hidden="true" data-kore-preview class="kore-calendar-preview" :data-invalid="calendar.isInvalid ? '' : undefined" :style>
        <span v-if="piece.isFirst && !calendar.preview!.allDay" class="kore-calendar-preview-time">{{ calendar.formatter.timeRange(calendar.preview!.start, calendar.preview!.end) }}</span>
    </div>
</template>
