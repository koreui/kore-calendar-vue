/*
 * Operaciones sobre tramos [start, end) de un eje.
 *
 * Derivado de FullCalendar v7.1.3 (`seg-placement/span-math.ts`), MIT. Ver
 * THIRD-PARTY-NOTICES.md.
 */
export interface Span {
    readonly start: number;
    readonly end: number;
}

export function overlapOf(a: Span, b: Span): Span | null {
    const start = Math.max(a.start, b.start);
    const end = Math.min(a.end, b.end);
    return start < end ? { start, end } : null;
}

function lowerBound(entries: readonly Span[], start: number): number {
    let [low, high] = [0, entries.length];
    while (low < high) {
        const middle = (low + high) >> 1;
        if (entries[middle]!.start < start) low = middle + 1;
        else high = middle;
    }
    return low;
}

/** `entries` va ordenada y sin solapes: basta con mirar desde el anterior al primero. */
export function crossing<T extends Span>(entries: readonly T[], span: Span): T[] {
    const found: T[] = [];
    for (let i = Math.max(0, lowerBound(entries, span.start) - 1); i < entries.length; i++) {
        const entry = entries[i]!;
        if (entry.start >= span.end) break;
        if (entry.end > span.start) found.push(entry);
    }
    return found;
}

export function insertSpan<T extends Span>(entries: T[], entry: T): void {
    entries.splice(lowerBound(entries, entry.start), 0, entry);
}

/** Lo que queda de `span` al quitarle `covered`, que va en orden. */
export function subtract(span: Span, covered: readonly Span[]): Span[] {
    const rest: Span[] = [];
    let cursor = span.start;
    for (const { start, end } of covered) {
        if (end <= cursor) continue;
        if (start >= span.end) break;
        if (start > cursor) rest.push({ start: cursor, end: start });
        cursor = Math.max(cursor, end);
        if (cursor >= span.end) break;
    }
    if (cursor < span.end) rest.push({ start: cursor, end: span.end });
    return rest;
}

/** Añade `added` a una unión de tramos, fundiendo los que toca. */
export function union(spans: readonly Span[], added: Span): Span[] {
    const before: Span[] = [];
    const after: Span[] = [];
    let { start, end } = added;
    for (const span of spans) {
        if (span.end <= start) before.push(span);
        else if (end <= span.start) after.push(span);
        else [start, end] = [Math.min(start, span.start), Math.max(end, span.end)];
    }
    return [...before, { start, end }, ...after];
}
