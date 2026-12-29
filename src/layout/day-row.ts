/*
 * Una fila de días: los eventos se apilan y lo que no cabe va a «+N más».
 *
 * Derivado de FullCalendar v7.1.3 (`daygrid/seg-placement-adapter.ts`), MIT. Ver
 * THIRD-PARTY-NOTICES.md.
 */
import { byEventOrder, buildLevels, isPartial, placeExtras, rowsOf, sliceKey, whole, type Source } from './placement';

export interface DayRowOptions {
    /** Cuántos eventos caben, sin contar el aviso. */
    maxEvents?: number | null;
    /** Cuántas filas hay, contando la del aviso. */
    maxRows?: number | null;
    strict?: boolean;
    slicing?: boolean;
}

export interface PlacedSlice<T> {
    key: string;
    payload: T;
    /** Desde qué columna y hasta cuál, sin contarla. */
    start: number;
    end: number;
    row: number;
    isStart: boolean;
    isEnd: boolean;
    /** Solo se ve una parte: el resto está en un «+N más». */
    isSlice: boolean;
}

export interface DayRow<T> {
    slices: PlacedSlice<T>[];
    rowCount: number;
    /** Por columna: lo que no se ve y todo lo que hay. */
    cells: { hidden: T[]; all: T[] }[];
}

export function placeDayRow<T>(sources: readonly Source<T>[], columns: number, options: DayRowOptions = {}): DayRow<T> {
    const { maxEvents = null, maxRows = null, strict = false, slicing = true } = options;
    const limit = maxEvents ?? maxRows ?? Infinity;
    const built = buildLevels(sources, strict, Math.max(0, limit));
    const { levels, hidden } = placeExtras(
        built.levels.map((level) => level.map(whole)),
        built.excluded.map(whole),
        { strict, slicing, linkTakesRow: maxEvents === null && maxRows !== null },
    );

    const rows = rowsOf(levels);
    const slices = [...rows]
        .sort(([a], [b]) => a.start - b.start || byEventOrder(a, b))
        .map(([slice, row]): PlacedSlice<T> => ({
            key: sliceKey(slice),
            payload: slice.source.payload,
            start: slice.start,
            end: slice.end,
            row,
            isStart: slice.isStart,
            isEnd: slice.isEnd,
            isSlice: isPartial(slice),
        }));

    const cells = Array.from({ length: columns }, () => ({ hidden: [] as T[], all: [] as T[] }));
    for (const source of sources) {
        for (let column = source.start; column < source.end; column++) cells[column]!.all.push(source.payload);
    }
    for (const slice of hidden.sort(byEventOrder)) {
        for (let column = slice.start; column < slice.end; column++) cells[column]!.hidden.push(slice.source.payload);
    }
    return { slices, rowCount: slices.reduce((count, { row }) => Math.max(count, row + 1), 0), cells };
}
