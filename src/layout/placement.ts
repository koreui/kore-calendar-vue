/*
 * Reparto en niveles: quién va en qué fila y qué se esconde en «+N más».
 *
 * Derivado de FullCalendar v7.1.3 (`seg-placement/kernel.ts`), MIT. Ver
 * THIRD-PARTY-NOTICES.md.
 */
import { crossing, insertSpan, overlapOf, subtract, union, type Span } from './spans';

/** Lo que se coloca. `order` es su puesto entre los eventos y es único. */
export interface Source<T> extends Span {
    readonly key: string;
    readonly order: number;
    /** El evento empieza aquí, no viene de la fila anterior. */
    readonly isStart: boolean;
    readonly isEnd: boolean;
    readonly payload: T;
}

/** Un trozo de una fuente: entera, o partida para que quepa. */
export interface Slice<T> extends Span {
    readonly source: Source<T>;
    readonly isStart: boolean;
    readonly isEnd: boolean;
}

export const whole = <T>(source: Source<T>): Slice<T> => ({
    source, start: source.start, end: source.end, isStart: source.isStart, isEnd: source.isEnd,
});

const cut = <T>(slice: Slice<T>, { start, end }: Span): Slice<T> => ({
    source: slice.source,
    start,
    end,
    isStart: slice.isStart && start === slice.start,
    isEnd: slice.isEnd && end === slice.end,
});

export const isPartial = ({ source, start, end }: Slice<unknown>): boolean => start !== source.start || end !== source.end;
export const sliceKey = (slice: Slice<unknown>): string => (isPartial(slice) ? `${slice.source.key}:${slice.start}:slice` : slice.source.key);

export const byEventOrder = (a: Slice<unknown>, b: Slice<unknown>): number =>
    a.source.order - b.source.order || a.start - b.start || b.end - a.end;

function packedLevel(levels: readonly (readonly Span[])[], span: Span, strict: boolean): number {
    if (strict) return levels.findLastIndex((level) => crossing(level, span).length > 0) + 1;
    const free = levels.findIndex((level) => crossing(level, span).length === 0);
    return free < 0 ? levels.length : free;
}

/** Cada una en el primer nivel libre. Con `strict`, nunca por encima de una anterior con la que choca. */
export function buildLevels<T>(sources: readonly Source<T>[], strict: boolean, maxLevels = Infinity): { levels: Source<T>[][]; excluded: Source<T>[] } {
    const levels: Source<T>[][] = [];
    const excluded: Source<T>[] = [];
    for (const source of sources) {
        const level = packedLevel(levels, source, strict);
        if (level >= maxLevels) excluded.push(source);
        else insertSpan(levels[level] ??= [], source);
    }
    return { levels, excluded };
}

interface HiddenHull<T> extends Span {
    slices: Slice<T>[];
}

/** Lo escondido que se toca comparte un solo «+N más». Devuelve lo que ese aviso ocupa de nuevo. */
function hideIn<T>(hulls: HiddenHull<T>[], slice: Slice<T>): Span[] {
    const added = subtract(slice, hulls);
    const touched = hulls.filter((hull) => overlapOf(hull, slice));
    const hull = {
        start: Math.min(slice.start, ...touched.map(({ start }) => start)),
        end: Math.max(slice.end, ...touched.map(({ end }) => end)),
        slices: [slice, ...touched.flatMap(({ slices }) => slices)],
    };
    const rest = hulls.filter((other) => !touched.includes(other));
    insertSpan(rest, hull);
    hulls.splice(0, hulls.length, ...rest);
    return added;
}

export interface HiddenGroup<T> extends Span {
    key: string;
    sources: Source<T>[];
}

/** Los grupos de fuentes escondidas que se tocan entre sí. */
export function groupHidden<T>(hidden: readonly Source<T>[]): HiddenGroup<T>[] {
    const hulls: HiddenHull<T>[] = [];
    for (const source of hidden) hideIn(hulls, whole(source));
    return hulls.map(({ start, end, slices }) => {
        const sources = slices.sort(byEventOrder).map(({ source }) => source);
        return { key: sources[0]!.key, start, end, sources };
    });
}

/** Un trozo más se paga: partir en tres solo si enseña bastante más. */
const MAX_SLICES = 3;
const SLICE_PENALTY = 0.15;

interface Plan<T> {
    level: number;
    slices: Slice<T>[];
    score: number;
}

interface Reservation extends Span {
    readonly level: number;
}

export interface ExtrasOptions {
    strict: boolean;
    /** Partir un evento para enseñar al menos una parte. */
    slicing: boolean;
    /** El «+N más» ocupa él mismo la última fila. */
    linkTakesRow: boolean;
}

/** Busca sitio para los que no cupieron. Lo que no lo tiene, a `hidden`. */
export function placeExtras<T>(
    initial: readonly (readonly Slice<T>[])[],
    extras: readonly Slice<T>[],
    { strict, slicing, linkTakesRow }: ExtrasOptions,
): { levels: Slice<T>[][]; hidden: Slice<T>[] } {
    const levels = initial.map((level) => [...level]);
    const hidden: Slice<T>[] = [];
    const hulls: HiddenHull<T>[] = [];
    const reservations: Reservation[] = [];
    // Una pila: lo último que se saca de su sitio se recoloca antes.
    const pending: ({ slice: Slice<T> } | { link: Span })[] = extras.map((slice) => ({ slice })).reverse();

    /** Entre qué niveles puede ir sin romper el orden ni pisar un aviso. */
    const fence = (slice: Slice<T>): [min: number, max: number] => {
        let [min, max] = [0, levels.length];
        for (const { level } of crossing(reservations, slice)) max = Math.min(max, level);
        if (strict) {
            levels.forEach((level, index) => {
                for (const { source } of crossing(level, slice)) {
                    if (source.order < slice.source.order) min = Math.max(min, index + 1);
                    else if (source.order > slice.source.order) max = Math.min(max, index);
                }
            });
        }
        return [min, max];
    };

    const bestPlan = (slice: Slice<T>): Plan<T> | null => {
        let best: Plan<T> | null = null;
        const total = slice.end - slice.start;
        for (let level = 0; level < levels.length; level++) {
            let blockers: Span[] = crossing(levels[level]!, slice);
            for (const reservation of reservations) {
                if (level >= reservation.level) blockers = union(blockers, reservation);
            }
            const runs = subtract(slice, blockers).map((span) => cut(slice, span)).filter((run) => {
                const [min, max] = fence(run);
                return level >= min && level < max;
            }).sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);

            let shown = 0;
            for (let count = 1; count <= Math.min(MAX_SLICES, runs.length); count++) {
                shown += runs[count - 1]!.end - runs[count - 1]!.start;
                const score = shown / total - SLICE_PENALTY * (count - 1);
                if (!best || score > best.score || (score === best.score && count < best.slices.length)) {
                    best = { level, slices: runs.slice(0, count), score };
                }
            }
        }
        return best && { ...best, slices: best.slices.sort(byEventOrder) };
    };

    const hide = (slice: Slice<T>) => {
        hidden.push(slice);
        const added = hideIn(hulls, slice);
        if (linkTakesRow) pending.push(...added.map((link) => ({ link })).reverse());
    };

    const place = (slice: Slice<T>) => {
        const [min, max] = fence(slice);
        for (let level = min; level < max; level++) {
            if (crossing(levels[level]!, slice).length) continue;
            insertSpan(levels[level]!, slice);
            return;
        }
        const plan = slicing ? bestPlan(slice) : null;
        if (!plan) {
            hide(slice);
            return;
        }
        for (const part of plan.slices) insertSpan(levels[plan.level]!, part);
        for (const span of subtract(slice, plan.slices)) hide(cut(slice, span));
    };

    /** El aviso echa de la última fila a quien esté en sus columnas. */
    const reserve = (link: Span) => {
        const last = levels.at(-1);
        if (!last) return;
        const victims = crossing(last, link);
        insertSpan(reservations, { ...link, level: levels.length - 1 });
        for (const victim of victims) {
            last.splice(last.indexOf(victim), 1);
            const covered = slicing ? overlapOf(victim, link) : null;
            if (!covered) {
                hide(victim);
                continue;
            }
            hide(cut(victim, covered));
            pending.push(...subtract(victim, [link]).map((span) => ({ slice: cut(victim, span) })).reverse());
        }
    };

    for (let next = pending.pop(); next; next = pending.pop()) {
        if ('slice' in next) place(next.slice);
        else reserve(next.link);
    }
    return { levels, hidden };
}

/** La fila de cada trozo: justo debajo de lo que tiene encima, sin dejar huecos. */
export function rowsOf<T>(levels: readonly (readonly Slice<T>[])[]): Map<Slice<T>, number> {
    const packed: Slice<T>[][] = [];
    const rows = new Map<Slice<T>, number>();
    for (const slice of levels.flat()) {
        let [row, level] = [0, 0];
        packed.forEach((placed, index) => {
            for (const other of crossing(placed, slice)) {
                row = Math.max(row, rows.get(other)! + 1);
                level = index + 1;
            }
        });
        insertSpan(packed[level] ??= [], slice);
        rows.set(slice, row);
    }
    return rows;
}
