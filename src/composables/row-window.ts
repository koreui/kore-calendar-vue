/** Qué filas se pintan: con cientos de recursos, solo las que se ven, una pantalla más a cada lado y `keep`. */
import { computed, onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from 'vue';

/** Sin medir todavía, como en el servidor. */
const FIRST_ROWS = 40;

/** La última posición que no pasa de `at`. `offsets` va en orden. */
function indexAt(offsets: readonly number[], at: number): number {
    let [low, high] = [0, offsets.length - 1];
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (offsets[middle]! <= at) low = middle;
        else high = middle - 1;
    }
    return low;
}

export function useRowWindow(scroller: Readonly<Ref<HTMLElement | null>>, heights: () => readonly number[], after: () => number, keep: () => number) {
    const top = shallowRef(0);
    const size = shallowRef(0);
    let frame = 0;
    let observer: ResizeObserver | undefined;

    const isActive = computed(() => heights().length > after());
    /** Dónde empieza cada fila, y al final, dónde acaba la última. */
    const offsets = computed(() => {
        const list = [0];
        for (const height of heights()) list.push(list.at(-1)! + height);
        return list;
    });
    const from = computed(() => (isActive.value && size.value ? indexAt(offsets.value, top.value - size.value) : 0));
    const to = computed(() => {
        const total = heights().length;
        if (!isActive.value) return total;
        return Math.min(total, size.value ? indexAt(offsets.value, top.value + 2 * size.value) + 1 : FIRST_ROWS);
    });
    /** Las filas que se pintan, con el hueco que deja cada una por encima. */
    const shown = computed(() => {
        const indexes = Array.from({ length: Math.max(0, to.value - from.value) }, (_, i) => from.value + i);
        const kept = keep();
        if (kept >= 0 && kept < from.value) indexes.unshift(kept);
        else if (kept >= to.value) indexes.push(kept);
        let end = 0;
        return indexes.map((index) => {
            const gap = offsets.value[index]! - end;
            end = offsets.value[index + 1]!;
            return { index, gap };
        });
    });
    const rest = computed(() => offsets.value.at(-1)! - (offsets.value[(shown.value.at(-1)?.index ?? -1) + 1] ?? 0));

    const measure = (): void => {
        if (!scroller.value) return;
        top.value = scroller.value.scrollTop;
        size.value = scroller.value.clientHeight;
    };
    const onScroll = (): void => {
        if (!isActive.value) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(measure);
    };
    // Hasta ahora no hacía falta saber por dónde iba el desplazamiento.
    watch(isActive, measure, { flush: 'post' });
    onMounted(() => {
        measure();
        if (typeof ResizeObserver === 'undefined' || !scroller.value) return;
        observer = new ResizeObserver(measure);
        observer.observe(scroller.value);
    });
    onBeforeUnmount(() => {
        cancelAnimationFrame(frame);
        observer?.disconnect();
    });
    return { isActive, shown, rest, onScroll };
}
