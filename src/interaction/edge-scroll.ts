/** Arrastrar cerca de un borde desplaza lo que haya que desplazar: el calendario y, después, la página. */
const EDGE = 48;

/** Lo que tapan la cabecera y la columna fijas de un calendario. */
const covered = (el: Element, name: 'head' | 'gutter', side: 'height' | 'width'): number =>
    el.querySelector(`[data-kore-${name}]`)?.getBoundingClientRect()[side] ?? 0;

/** Dice si ha movido algo. `allows`: hacia dónde se puede; −1 es hacia arriba o hacia la izquierda. */
export function scrollAtEdge(from: Element, x: number, y: number, allows: (axis: 'x' | 'y', way: number) => boolean): boolean {
    let hasMoved = false;
    for (const axis of ['y', 'x'] as const) {
        const isY = axis === 'y';
        const [at, size, name] = isY ? [y, window.innerHeight, 'scrollTop' as const] : [x, window.innerWidth, 'scrollLeft' as const];
        for (let node: Element | null = from; node; node = node.parentElement) {
            const isPage = node === document.documentElement;
            const style = getComputedStyle(node);
            if (isPage || /auto|scroll/.test(isY ? style.overflowY : style.overflowX)) {
                const box = isPage ? null : node.getBoundingClientRect();
                const isRtl = style.direction === 'rtl';
                const inset = isPage ? 0 : isY ? covered(node, 'head', 'height') : covered(node, 'gutter', 'width');
                const end = Math.min((isY ? box?.bottom : box?.right) ?? Infinity, size) - EDGE - (!isY && isRtl ? inset : 0);
                const start = Math.max((isY ? box?.top : box?.left) ?? 0, 0) + EDGE + (isY || !isRtl ? inset : 0);
                const by = at > end ? at - end : at < start ? at - start : 0;
                const was = node[name];
                if (by && allows(axis, Math.sign(by))) node.scrollBy({ [isY ? 'top' : 'left']: Math.sign(by) * Math.max(1, Math.min(Math.abs(by), EDGE) / 4), behavior: 'instant' });
                if (node[name] !== was) {
                    hasMoved = true;
                    break;
                }
            }
            // Lo de detrás de un modal no se mueve.
            if (style.position === 'fixed') break;
        }
    }
    return hasMoved;
}
