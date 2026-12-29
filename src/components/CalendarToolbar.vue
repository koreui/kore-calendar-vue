<script setup lang="ts">
import { KoreButton, KoreSpinner } from '@kore-ui/vue';
import { ChevronLeft, ChevronRight, ChevronsUpDown, Plus } from '@lucide/vue';
import { computed } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import type { KoreCalendarView } from '../time/view';

const props = defineProps<{ title: string; view: KoreCalendarView; views: readonly KoreCalendarView[]; loading: boolean; creatable: boolean }>();
const emit = defineEmits<{ previous: []; today: []; next: []; view: [view: KoreCalendarView]; create: [] }>();
defineSlots<{ actions?(): unknown }>();

const { text } = useCalendarContext();
const hasViews = computed(() => props.views.length > 1);

function pick(event: Event): void {
    const select = event.target as HTMLSelectElement;
    emit('view', select.value as KoreCalendarView);
    // Quien gobierna la vista puede no aceptarla.
    select.value = props.view;
}
</script>

<template>
    <div class="@container">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-2 @2xl:gap-x-4">
            <div class="flex items-center gap-1">
                <KoreButton size="sm" variant="outline" color="secondary" class="kore-calendar-target [&_svg]:rtl:rotate-180" :icon="ChevronLeft" :aria-label="text('previous')" @click="emit('previous')" />
                <KoreButton size="sm" variant="outline" color="secondary" class="kore-calendar-target" :label="text('today')" @click="emit('today')" />
                <KoreButton size="sm" variant="outline" color="secondary" class="kore-calendar-target [&_svg]:rtl:rotate-180" :icon="ChevronRight" :aria-label="text('next')" @click="emit('next')" />
            </div>
            <h2
                class="flex items-center gap-2 text-lg font-semibold break-words"
                :class="hasViews ? [creatable ? 'basis-[calc(100%-4rem)]' : 'basis-full', 'order-first min-w-0 grow @2xl:order-none @2xl:min-w-48 @2xl:flex-1 @2xl:basis-0'] : 'min-w-48 flex-1'"
            >
                <span aria-live="polite" aria-atomic="true">{{ title }}</span>
                <KoreSpinner v-if="loading" class="size-4 shrink-0 text-kore-muted-fg" />
            </h2>
            <!-- Antes que las vistas: si son muchas, son ellas las que bajan a otra línea. En estrecho va junto al título. -->
            <KoreButton v-if="creatable" size="sm" class="kore-calendar-target" :class="hasViews && 'order-first @2xl:order-none'" :icon="Plus" :aria-label="text('form_create')" @click="emit('create')"><span class="hidden @2xl:inline">{{ text('form_create') }}</span></KoreButton>
            <slot name="actions" />
            <template v-if="hasViews">
                <div role="group" :aria-label="text('views')" class="hidden flex-wrap gap-0.5 rounded-kore-md bg-kore-muted p-0.5 @2xl:flex">
                    <KoreButton
                        v-for="name in views"
                        :key="name"
                        size="sm"
                        :variant="name === view ? 'outline' : 'ghost'"
                        color="secondary"
                        class="kore-calendar-target"
                        :class="name !== view && 'text-kore-muted-fg hover:text-kore-fg'"
                        :label="text(`view_${name}`)"
                        :aria-pressed="name === view"
                        @click="emit('view', name)"
                    />
                </div>
                <div class="relative min-w-48 flex-1 @2xl:hidden">
                    <select :value="view" :aria-label="text('views')" class="kore-calendar-select kore-calendar-target block w-full appearance-none truncate py-1.5 ps-2.5 pe-7 kore-control" @change="pick">
                        <option v-for="name in views" :key="name" :value="name">{{ text(`view_${name}`) }}</option>
                    </select>
                    <ChevronsUpDown class="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-kore-muted-fg" aria-hidden="true" />
                </div>
            </template>
        </div>
    </div>
</template>
