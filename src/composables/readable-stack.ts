/** Cuántos eventos a la vez se pueden leer uno al lado de otro, según lo que mida una columna. */
import { computed, onBeforeUnmount, onMounted, shallowRef, type ComputedRef, type ShallowRef } from 'vue';

/** Lo que necesita uno, y lo que ocupan las horas y una columna como poco, en píxeles. */
const EVENT = 36;
const HOURS = 64;
const COLUMN = 72;

/** `null`, sin límite, hasta que se puede medir. */
export function useReadableStack(root: Readonly<ShallowRef<HTMLElement | null>>, columns: () => number): ComputedRef<number | null> {
    const width = shallowRef(0);
    let observer: ResizeObserver | undefined;
    onMounted(() => {
        const measure = (): void => void (width.value = root.value?.offsetWidth ?? 0);
        measure();
        if (typeof ResizeObserver === 'undefined' || !root.value) return;
        observer = new ResizeObserver(measure);
        observer.observe(root.value);
    });
    onBeforeUnmount(() => observer?.disconnect());
    return computed(() => (width.value ? Math.max(2, Math.floor(Math.max(COLUMN, (width.value - HOURS) / columns()) / EVENT)) : null));
}
