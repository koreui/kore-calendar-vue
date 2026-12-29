/** Salas, personas, vehículos: aquello a lo que pertenece un evento. */
import { parseHours, type HoursBlock, type KoreBusinessHours } from '../time/hours';

export interface KoreCalendarResource<Meta = unknown> {
    id: string | number;
    title: string;
    /** El recurso del que cuelga. */
    parentId?: string | number | null;
    group?: string | null;
    /** El de sus eventos, si no dicen otro. */
    color?: string | null;
    /** Los que lo tienen van delante. El resto, por título. */
    order?: number | null;
    /** Su horario, en vez del del calendario. */
    businessHours?: KoreBusinessHours | null;
    meta?: Meta;
}

export interface ResourceNode<Meta = unknown> {
    id: string;
    resource: KoreCalendarResource<Meta>;
    depth: number;
    /** `null`: el del calendario. */
    hours: HoursBlock[] | null;
}

/**
 * En el orden en que se pintan, cada uno detrás de su padre. Un id repetido se salta, y lo
 * que cuelga de un padre que no existe o de sí mismo sale en la raíz.
 */
export function readResources<Meta>(
    resources: readonly KoreCalendarResource<Meta>[],
    locale?: string,
    onProblem?: (resource: KoreCalendarResource<Meta>, reason: string) => void,
): ResourceNode<Meta>[] {
    const byId = new Map<string, KoreCalendarResource<Meta>>();
    for (const resource of resources) {
        const id = String(resource.id);
        if (byId.has(id)) onProblem?.(resource, 'su id está repetido');
        else byId.set(id, resource);
    }

    const { compare } = new Intl.Collator(locale, { numeric: true, sensitivity: 'accent' });
    const sorted = [...byId].sort(([idA, a], [idB, b]) =>
        (a.order ?? Infinity) === (b.order ?? Infinity)
            ? compare(a.title, b.title) || compare(idA, idB)
            : (a.order ?? Infinity) - (b.order ?? Infinity));

    const children = new Map<string | null, [string, KoreCalendarResource<Meta>][]>();
    for (const entry of sorted) {
        const [, resource] = entry;
        const parent = resource.parentId == null ? null : String(resource.parentId);
        const known = parent !== null && byId.has(parent);
        if (parent !== null && !known) onProblem?.(resource, `su padre «${parent}» no existe`);
        const key = known ? parent : null;
        children.set(key, [...children.get(key) ?? [], entry]);
    }

    const nodes: ResourceNode<Meta>[] = [];
    const done = new Set<string>();
    const walk = ([id, resource]: [string, KoreCalendarResource<Meta>], depth: number) => {
        if (done.has(id)) return;
        done.add(id);
        nodes.push({ id, resource, depth, hours: resource.businessHours == null ? null : parseHours(resource.businessHours) });
        for (const child of children.get(id) ?? []) walk(child, depth + 1);
    };
    for (const root of children.get(null) ?? []) walk(root, 0);
    // Lo que queda da vueltas sobre sí mismo.
    for (const entry of sorted) {
        if (done.has(entry[0])) continue;
        onProblem?.(entry[1], 'cuelga de sí mismo');
        walk(entry, 0);
    }
    return nodes;
}

/** Los que no son de ninguno de estos recursos. */
export function withoutResource<T extends { resourceIds: readonly string[] }>(items: readonly T[], resources: readonly ResourceNode[]): T[] {
    const known = new Set(resources.map(({ id }) => id));
    return items.filter(({ resourceIds }) => !resourceIds.some((id) => known.has(id)));
}

/** Los eventos de cada recurso. */
export function byResource<T extends { resourceIds: readonly string[] }>(items: readonly T[]): Map<string, T[]> {
    const index = new Map<string, T[]>();
    for (const item of items) {
        for (const id of item.resourceIds) {
            const own = index.get(id);
            if (own) own.push(item);
            else index.set(id, [item]);
        }
    }
    return index;
}
