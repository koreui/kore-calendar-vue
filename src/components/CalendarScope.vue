<script setup lang="ts">
/** «Reunión» se repite: ¿esta, las siguientes o todas? */
import { KoreButton, KoreModal } from '@kore-ui/vue';
import { ref } from 'vue';
import { useCalendarContext } from '../composables/calendar-context';
import type { KoreCalendarScope } from '../interaction/changes';

defineProps<{ title: string; question: string; returnFocus: () => HTMLElement | null | undefined }>();
const emit = defineEmits<{ choose: [scope: KoreCalendarScope | null] }>();

const { text } = useCalendarContext();
const isOpen = ref(true);
const scopes = ['this', 'following', 'all'] as const;

function close(scope: KoreCalendarScope | null): void {
    isOpen.value = false;
    emit('choose', scope);
}
</script>

<template>
    <KoreModal :open="isOpen" :title :description="question" size="sm" :return-focus="returnFocus" @update:open="(open) => open || close(null)">
        <div class="grid gap-2">
            <KoreButton v-for="scope in scopes" :key="scope" variant="outline" color="secondary" class="w-full justify-start" :autofocus="scope === 'this'" :label="text(`scope_${scope}`)" @click="close(scope)" />
        </div>
        <template #footer>
            <KoreButton variant="ghost" color="secondary" :label="text('form_cancel')" @click="close(null)" />
        </template>
    </KoreModal>
</template>
