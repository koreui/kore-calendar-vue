<script setup lang="ts">
/** El formulario de un evento. Sigue abierto hasta que se guarda: si no se puede, dice por qué. */
import { KoreAlert, KoreButton, KoreDatepicker, KoreInput, KoreModal, KoreSelect, KoreTimePicker, KoreToggle, provideKoreErrors, type KoreErrorBag } from '@kore-ui/vue';
import { Ban } from '@lucide/vue';
import { computed, nextTick, reactive, ref, shallowRef, toRaw, useId, useTemplateRef, watch } from 'vue';
import { colorStyle, cssColor } from '../color';
import { useCalendarContext } from '../composables/calendar-context';
import type { CalendarItem } from '../data/events';
import type { ResourceNode } from '../data/resources';
import type { FormFailure, KoreCalendarDraft, KoreCalendarRepeat } from '../interaction/changes';
import { dropMidnight, fieldsOf, giveTimes, readSpan, shiftStart, type FormStart } from '../interaction/form';
import { TITLE_MAX, type Draft } from '../interaction/rules';
import type { KoreCalendarMessages } from '../locale/es';
import { formatDate, startOfDay, weekdayOf, type Marker } from '../time/marker';

const props = defineProps<{
    /** `null`: es nuevo. */
    item: CalendarItem | null;
    opened: FormStart;
    resources: readonly ResourceNode[];
    /** Esa hora se la salta el cambio de hora de ese día. */
    isSkipped: (at: Marker) => boolean;
    can: { move: boolean; resize: boolean; resource: boolean };
    withRepeat: boolean;
    submit: (draft: Draft, extra: Pick<KoreCalendarDraft, 'repeat' | 'meta'>) => Promise<FormFailure | 'saved' | null>;
    remove: () => Promise<FormFailure | 'saved' | null>;
    /** El control desde el que se abrió puede ser otro tras guardar. */
    returnFocus: () => HTMLElement | null | undefined;
}>();
const emit = defineEmits<{ closed: [] }>();
const slots = defineSlots<{ default?(props: { meta: Record<string, any> }): unknown }>();

const { text, settings, titleOf } = useCalendarContext();
const id = useId();
const form = useTemplateRef<HTMLFormElement>('form');
const isOpen = ref(true);
const isConfirming = ref(false);
const running = shallowRef<'save' | 'delete' | null>(null);

const fields = reactive(fieldsOf(props.opened));
const repeat = ref<KoreCalendarRepeat | null>(null);
const until = ref<string | null>(null);
const meta = reactive<Record<string, any>>(JSON.parse(JSON.stringify(props.item?.event.meta ?? {})));

const errors = shallowRef<KoreErrorBag>({});
const reason = shallowRef('');
provideKoreErrors(errors);
async function fail(all: KoreErrorBag, why = ''): Promise<void> {
    errors.value = all;
    reason.value = '';
    await nextTick();
    // Un error puede ser de un campo que no se ve, o que no está: ese se dice arriba.
    const shown = form.value?.textContent ?? '';
    const messages = Object.values(all).flatMap((error) => (Array.isArray(error) ? error[0] : error) || []);
    const lost = messages.filter((message) => !shown.includes(message.trim()));
    reason.value = messages.length ? [...new Set(lost)].join(' ') : why;
    form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}

const COLORS = ['primary', 'success', 'warning', 'destructive', 'info', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6', 'chart-7', 'chart-8'] as const;
/** El suyo, si no es de la lista: sin él, guardar lo borraría. */
const colors = computed(() => {
    const own = props.opened.color;
    const isOther = own && !(COLORS as readonly string[]).includes(own) && cssColor(own);
    return [
        ...(isOther ? [{ value: own, label: text('color_custom') }] : []),
        ...COLORS.map((value) => ({ value: value as string, label: text(`color_${value.replace('-', '_')}` as keyof KoreCalendarMessages) })),
    ];
});
// Sin fecha de fin no hay hora de fin. Al revés no: puede estar cambiándola.
watch(() => fields.endDate, (date) => {
    if (!date && !fields.allDay) fields.endTime = null;
});
const REPEATS = ['day', 'weekday', 'week', 'month', 'year'] as const;
const repeats = REPEATS.map((value) => ({ value, label: text(`repeat_${value}`) }));
const rooms = computed(() => props.resources.map(({ id: value, resource }) => ({ value, label: resource.title })));
const hasRepeat = computed(() => props.withRepeat && !props.item?.event.recurring);
/** Como las escribe el calendario: `3:00 PM` o `15:00`. */
const timeFormat = computed(() => (new Intl.DateTimeFormat(settings.locale, settings.formats.time ?? { hour: 'numeric' }).resolvedOptions().hour12 ? '12' : '24'));
const picker = computed(() => ({ locale: settings.locale, startOfWeek: settings.firstDay, placeholder: text('form_pick_date') }));

function setAllDay(value?: boolean | null): void {
    fields.allDay = Boolean(value);
    if (value) dropMidnight(fields);
    else giveTimes(fields, settings.scrollTime.slice(0, 5).padStart(5, '0'), settings.defaultMinutes * 60);
}

function check(): Draft | null {
    // Una hora de fin sin fecha es ese mismo día.
    if (!fields.allDay && fields.endTime && !fields.endDate) fields.endDate = fields.startDate;
    // Y quitar la de un evento de un solo día es dejarlo sin final.
    if (!fields.allDay && !fields.endTime && fields.endDate === fields.startDate) fields.endDate = null;
    const { start, end } = readSpan(fields, props.opened);
    const found: KoreErrorBag = {};
    const title = fields.title.trim();
    if (!title) found.title = text('form_required');
    else if ([...title].length > TITLE_MAX) found.title = text('form_too_long', { max: TITLE_MAX });
    if (!fields.startDate) found.start = text('form_required');
    else if (!fields.allDay && !fields.startTime) found.start_time = text('form_required');
    if (fields.endDate && !fields.allDay && !fields.endTime) found.end_time = text('form_required');
    if (!fields.allDay && start !== null && start !== props.item?.start && props.isSkipped(start)) found.start_time = text('form_skipped');
    // Acabar justo cuando cambia la hora sí se puede: el minuto de antes existe.
    if (!fields.allDay && end !== null && end !== props.item?.end && props.isSkipped(end) && props.isSkipped(end - 60)) found.end_time = text('form_skipped');
    if (start !== null && end !== null && (fields.allDay ? end <= start : end < start)) {
        found[fields.allDay || fields.endDate !== fields.startDate ? 'end' : 'end_time'] = text('form_end_before_start');
    }
    if (hasRepeat.value && repeat.value && until.value && start !== null && until.value < formatDate(startOfDay(start))) found.until = text('form_until_before_start');
    if (hasRepeat.value && repeat.value === 'weekday' && start !== null && [0, 6].includes(weekdayOf(start))) found.repeat = text('form_repeat_weekend');
    void fail(found);
    if (Object.keys(found).length || start === null) return null;
    return { title, start, end, allDay: fields.allDay, resourceId: fields.resourceId || null, color: fields.color || null };
}

async function run(what: 'save' | 'delete', task: () => Promise<FormFailure | 'saved' | null>): Promise<void> {
    if (running.value) return;
    running.value = what;
    try {
        const result = await task();
        if (result === 'saved') return void (isOpen.value = false);
        if (result) await fail(result.errors, result.reason);
    } finally {
        running.value = null;
    }
}

function save(): void {
    const draft = running.value ? null : check();
    if (!draft) return;
    void run('save', () => props.submit(draft, {
        ...(hasRepeat.value && repeat.value && { repeat: { every: repeat.value, until: until.value || null } }),
        ...(slots.default && { meta: JSON.parse(JSON.stringify(toRaw(meta))) }),
    }));
}

function askRemove(): void {
    // Al elegir a qué alcanza ya se confirma.
    if (props.item?.event.recurring) void run('delete', props.remove);
    else isConfirming.value = true;
}

function remove(): void {
    isConfirming.value = false;
    void run('delete', props.remove);
}
</script>

<template>
    <KoreModal
        v-model:open="isOpen"
        :title="text(item ? 'form_edit' : 'form_create')"
        size="lg"
        :close-on-click-away="false"
        :before-close="() => running === null"
        :return-focus="returnFocus"
        class="kore-calendar-form"
        @closed="emit('closed')"
    >
        <!-- `novalidate`: el aviso del navegador saldría en su idioma y no en el del calendario. -->
        <form :id="`${id}-form`" ref="form" novalidate class="flex flex-col gap-4 text-start" @submit.prevent="save">
            <KoreAlert v-if="reason" type="destructive" live="assertive" :description="reason" />

            <KoreInput v-model="fields.title" name="title" :label="text('form_title')" required autofocus autocomplete="off" />
            <KoreToggle :model-value="fields.allDay" :label="text('all_day')" :disabled="!can.resize || !can.move" @update:model-value="setAllDay" />

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div :class="fields.allDay && 'sm:col-span-2'">
                    <KoreDatepicker
                        v-bind="picker"
                        :model-value="fields.startDate"
                        name="start"
                        :label="text('form_start_date')"
                        required
                        :disabled="!can.move"
                        @update:model-value="shiftStart(fields, { startDate: $event ?? null, startTime: fields.startTime })"
                    />
                </div>
                <KoreTimePicker
                    v-if="!fields.allDay"
                    :model-value="fields.startTime"
                    name="start_time"
                    :label="text('form_start_time')"
                    :placeholder="text('form_pick_time')"
                    :time-format="timeFormat"
                    :minute-step="5"
                    required
                    :disabled="!can.move"
                    @update:model-value="shiftStart(fields, { startDate: fields.startDate, startTime: $event ?? null })"
                />
                <div :class="fields.allDay && 'sm:col-span-2'">
                    <KoreDatepicker v-bind="picker" v-model="fields.endDate" name="end" :label="text('form_end_date')" clearable :disabled="!can.resize" />
                </div>
                <KoreTimePicker
                    v-if="!fields.allDay"
                    v-model="fields.endTime"
                    name="end_time"
                    :label="text('form_end_time')"
                    :placeholder="text('form_pick_time')"
                    :time-format="timeFormat"
                    :minute-step="5"
                    clearable
                    :disabled="!can.resize"
                />
            </div>

            <div v-if="hasRepeat" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div :class="!repeat && 'sm:col-span-2'">
                    <KoreSelect v-model="repeat" name="repeat" :label="text('form_repeat')" :options="repeats" :placeholder="text('repeat_none')" clearable />
                </div>
                <KoreDatepicker v-if="repeat" v-bind="picker" v-model="until" name="until" :label="text('form_repeat_until')" clearable />
            </div>

            <KoreSelect
                v-if="rooms.length"
                v-model="fields.resourceId"
                name="resourceId"
                :label="text('form_resource')"
                :options="rooms"
                :placeholder="text('form_no_resource')"
                :searchable="rooms.length > 8"
                clearable
                :disabled="!can.resource"
            />

            <fieldset class="flex flex-col gap-1.5">
                <legend class="mb-1.5 text-sm font-medium text-kore-fg">{{ text('form_color') }}</legend>
                <div class="flex flex-wrap items-center gap-2">
                    <label v-for="{ value, label } in [{ value: null, label: text('form_no_color') }, ...colors]" :key="value ?? ''" class="relative inline-flex cursor-pointer" :title="label">
                        <input v-model="fields.color" type="radio" class="peer sr-only" :name="`${id}-color`" :value />
                        <span
                            class="kore-calendar-swatch flex size-7 items-center justify-center rounded-full border border-kore-border text-kore-muted-fg ring-offset-2 ring-offset-kore-surface kore-transition peer-checked:ring-2 peer-checked:ring-kore-fg peer-focus-visible:ring-2 peer-focus-visible:ring-kore-ring"
                            :style="colorStyle(value)"
                            aria-hidden="true"
                        ><Ban v-if="value === null" class="size-3.5" /></span>
                        <span class="sr-only">{{ label }}</span>
                    </label>
                </div>
                <p v-if="errors.color" class="text-sm text-kore-destructive-text" role="alert">{{ errors.color }}</p>
            </fieldset>

            <slot :meta />
        </form>

        <template #footer="{ close }">
            <KoreButton v-if="item" variant="ghost" color="destructive" class="me-auto" :label="text('form_delete')" :loading="running === 'delete'" :disabled="running === 'save'" @click="askRemove" />
            <KoreButton variant="outline" color="secondary" :label="text('form_cancel')" :disabled="running !== null" @click="close" />
            <KoreButton type="submit" :form="`${id}-form`" :label="text('form_save')" :loading="running === 'save'" :disabled="running === 'delete'" />
        </template>
    </KoreModal>

    <KoreModal v-if="item" v-model:open="isConfirming" role="alertdialog" size="sm" :title="text('form_delete_confirm', { title: titleOf(item) })" :description="text('form_delete_description')">
        <template #footer="{ close }">
            <KoreButton variant="outline" color="secondary" autofocus :label="text('form_cancel')" @click="close" />
            <KoreButton color="destructive" :label="text('form_delete')" @click="remove" />
        </template>
    </KoreModal>
</template>
