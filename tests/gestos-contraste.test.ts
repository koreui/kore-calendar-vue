/** Los gestos y formularios al azar que resolvió el crate (`tests/gestures.rs`): aquí tiene que salir lo mismo. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readEvents } from '../src/data/events';
import { readResources } from '../src/data/resources';
import { decide, decideDraft, resolveRules, type GestureRequest } from '../src/interaction/rules';
import { parseHours } from '../src/time/hours';
import { formatMarker, parseMarker } from '../src/time/marker';

const casos = JSON.parse(readFileSync(process.env.CASOS_GESTOS ?? `${import.meta.dirname}/fixtures/gestures.json`, 'utf8')) as any[];

it('decide lo mismo que el servidor', () => {
    expect(casos.length).toBeGreaterThanOrEqual(400);
    for (const [i, { page, request, result, slotMin }] of casos.entries()) {
        const items = readEvents<unknown>(page.events);
        const board = {
            items,
            rules: resolveRules(page.rules, { slotMinutes: 30, slotMin, timedSeconds: 3600, allDayDays: 1 }),
            hours: parseHours(page.businessHours),
            resources: new Map(readResources(page.resources).map((node) => [node.id, node])),
        };
        const item = items.find(({ key }) => key === request.key);
        const leido = Object.fromEntries(Object.entries(request).map(([clave, valor]) => [clave, ['start', 'end', 'edge'].includes(clave) && valor ? parseMarker(valor as string) : valor]));
        const salida = 'title' in request ? decideDraft(item ?? null, leido as any, board) : decide(item!, leido as GestureRequest, board);
        const { hasEnd: _, ...esperado } = result;
        const plano = 'placement' in salida
            ? { ...salida.placement, start: formatMarker(salida.placement.start), end: formatMarker(salida.placement.end) }
            : salida;
        expect(plano, `caso ${i}: ${JSON.stringify(request)}`).toEqual(esperado);
    }
});
