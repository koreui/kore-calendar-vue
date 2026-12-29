/** La rejilla es una sola parada del tabulador, y dentro se anda con las flechas. */
import { shallowRef, watch, type Ref } from 'vue';

export const isRtl = (el: Element): boolean => getComputedStyle(el).direction === 'rtl';

export function targetIndex(key: string, index: number, total: number, columns: number, rtl = false): number | null {
    const forward = rtl ? -1 : 1;
    const row = index - (index % columns);
    const next = ({
        ArrowRight: index + forward,
        ArrowLeft: index - forward,
        ArrowDown: index + columns,
        ArrowUp: index - columns,
        Home: row,
        End: Math.min(row + columns - 1, total - 1),
    } as Record<string, number>)[key];
    return next === undefined || next < 0 || next >= total || next === index ? null : next;
}

/** `home`: la celda a la que se entra, hoy si se ve. */
export function useRovingCells(root: Readonly<Ref<HTMLElement | null>>, grid: () => { total: number; columns: number; home: number }) {
    const active = shallowRef(grid().home);
    const cells = (): HTMLElement[] => [...root.value?.querySelectorAll<HTMLElement>('[data-kore-calendar-cell]') ?? []];

    watch(() => [grid().home, grid().total], () => {
        // Con el foco dentro, cambiar de mes no lo mueve de sitio.
        const isInside = cells().includes(document.activeElement as HTMLElement);
        active.value = isInside ? Math.min(active.value, grid().total - 1) : grid().home;
    });

    function onKeydown(event: KeyboardEvent): void {
        const list = cells();
        const index = list.indexOf(event.target as HTMLElement);
        if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
        const next = targetIndex(event.key, index, list.length, grid().columns, isRtl(root.value!));
        if (next === null) return;
        event.preventDefault();
        active.value = next;
        list[next]?.focus();
    }

    function onFocusin(event: FocusEvent): void {
        const index = cells().indexOf(event.target as HTMLElement);
        if (index >= 0) active.value = index;
    }

    return { active, onKeydown, onFocusin };
}
