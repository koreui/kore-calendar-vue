/**
 * Coloca el desplazamiento la primera vez que el elemento tiene tamaño: puede nacer en una
 * pestaña oculta. Con `KeepAlive` lo devuelve a donde estaba, que al sacarlo de la página se pierde.
 */
import { onActivated, onBeforeUnmount, onMounted, type Ref } from 'vue';

export function useInitialScroll(root: Readonly<Ref<HTMLElement | null>>, apply: (el: HTMLElement) => void): void {
    let observer: ResizeObserver | undefined;
    let left: [x: number, y: number] | null = null;
    onMounted(() => {
        const el = root.value;
        if (!el) return;
        el.addEventListener('scroll', () => (left = [el.scrollLeft, el.scrollTop]), { passive: true });
        if (el.clientHeight || typeof ResizeObserver === 'undefined') return apply(el);
        observer = new ResizeObserver(() => {
            if (!el.clientHeight) return;
            observer?.disconnect();
            apply(el);
        });
        observer.observe(el);
    });
    onActivated(() => {
        if (left && root.value) [root.value.scrollLeft, root.value.scrollTop] = left;
    });
    onBeforeUnmount(() => observer?.disconnect());
}
