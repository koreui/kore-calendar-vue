/** Coloca el desplazamiento la primera vez que el elemento tiene tamaño: puede nacer en una pestaña oculta. */
import { onBeforeUnmount, onMounted, type Ref } from 'vue';

export function useInitialScroll(root: Readonly<Ref<HTMLElement | null>>, apply: (el: HTMLElement) => void): void {
    let observer: ResizeObserver | undefined;
    onMounted(() => {
        const el = root.value;
        if (!el) return;
        if (el.clientHeight || typeof ResizeObserver === 'undefined') return apply(el);
        observer = new ResizeObserver(() => {
            if (!el.clientHeight) return;
            observer?.disconnect();
            apply(el);
        });
        observer.observe(el);
    });
    onBeforeUnmount(() => observer?.disconnect());
}
