/*
 * Una columna de horas: los que se solapan se reparten el ancho.
 *
 * Derivado de FullCalendar v7.1.3 (`timegrid/seg-placement-adapter.ts`), MIT. Ver
 * THIRD-PARTY-NOTICES.md.
 */
import { buildLevels, groupHidden, type HiddenGroup, type Source } from './placement';
import { crossing } from './spans';

export interface TimeColumnOptions {
    strict?: boolean;
    /** Cuántos caben uno al lado de otro. */
    maxStack?: number | null;
    /** Se pisan un poco, para que quepa más texto. */
    overlap?: boolean;
}

export interface PlacedEvent<T> {
    source: Source<T>;
    /** Separación de cada lado, de 0 a 1. */
    left: number;
    right: number;
    /** Cuántos tiene debajo, y cuántos encima. */
    depth: number;
    above: number;
}

export function placeTimeColumn<T>(sources: readonly Source<T>[], options: TimeColumnOptions = {}): { placed: PlacedEvent<T>[]; hidden: HiddenGroup<T>[] } {
    const { strict = false, maxStack = null, overlap = true } = options;
    const { levels, excluded } = buildLevels(sources, strict, maxStack === null ? Infinity : Math.max(0, maxStack));

    interface Node {
        source: Source<T>;
        level: number;
        deeper: Node[];
        root: Node;
        depth: number;
        above: number;
        /** Solo en la raíz: cuántas columnas tiene su grupo. */
        columns: number;
    }
    const nodeOf = new Map<Source<T>, Node>();
    levels.forEach((entries, level) => {
        for (const source of entries) {
            const node = { source, level, deeper: [], depth: 0, above: 0, columns: 0 } as unknown as Node;
            node.root = node;
            nodeOf.set(source, node);
        }
    });
    const nodes = [...nodeOf.values()];
    const rootOf = (node: Node): Node => {
        while (node.root !== node) node = node.root = node.root.root;
        return node;
    };

    // Dos que chocan, aunque sea a través de un tercero, se reparten las mismas columnas.
    for (const node of nodes) {
        for (let level = node.level + 1; level < levels.length; level++) {
            node.deeper.push(...crossing(levels[level]!, node.source).map((source) => nodeOf.get(source)!));
        }
        for (const other of node.deeper) {
            other.depth = Math.max(other.depth, node.depth + 1);
            rootOf(other).root = rootOf(node);
        }
    }
    for (const node of nodes) rootOf(node).columns = Math.max(rootOf(node).columns, node.level + 1);
    for (const node of nodes.toReversed()) {
        for (const other of node.deeper) node.above = Math.max(node.above, other.above + 1);
    }

    const placed = nodes.map((node): PlacedEvent<T> => {
        const { columns } = rootOf(node);
        const left = node.level / columns;
        const width = (Math.min(columns, ...node.deeper.map(({ level }) => level)) - node.level) / columns;
        return {
            source: node.source,
            left,
            right: Math.max(0, 1 - Math.min(1, left + (overlap ? 2 * width : width))),
            depth: node.depth,
            above: node.above,
        };
    }).sort((a, b) => a.source.start - b.source.start || a.source.order - b.source.order);
    return { placed, hidden: groupHidden(excluded) };
}
