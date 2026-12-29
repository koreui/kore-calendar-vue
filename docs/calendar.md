# KoreCalendar

Un calendario con nueve vistas: mes, semana, día, agenda, dos por recurso (salas, personas) y tres cronogramas. De momento es de solo lectura.

```bash
npm install @kore-ui/vue @kore-ui/calendar-vue
```

```css
@import 'tailwindcss';
@import '@kore-ui/vue/theme.css';
@import '@kore-ui/calendar-vue/theme.css';
```

Necesita `createKoreUi()` de `@kore-ui/vue`, del que toma los colores, el idioma y el enlace de Inertia.

## En el navegador

```vue
<script setup lang="ts">
import { KoreCalendar, type KoreCalendarEvent } from '@kore-ui/calendar-vue';

const eventos: KoreCalendarEvent[] = [
    { id: 1, title: 'Daily', start: '2026-10-12 09:00', end: '2026-10-12 09:15' },
    { id: 2, title: 'Feria', start: '2026-10-13', end: '2026-10-16', color: 'chart-3' },
];
</script>

<template>
    <KoreCalendar :events="eventos" @range-change="({ start, end }) => pedir(start, end)" />
</template>
```

Las horas son **de pared**, sin zona, y se pintan tal como llegan. `end` no entra: la feria acaba el 15.

`range-change` salta al montar y cada vez que se ven otros días. `v-model:view` y `v-model:date` (`2026-10-12`) son opcionales.

## Con Rust e Inertia

```rust
use kore_calendar_core::{Calendar, CalendarEvent, Marker, View, ViewOptions, ViewRange, WallClock};

let calendario = Calendar::new(WallClock::new("Europe/Madrid")?);
let rango = ViewRange::new(vista, fecha, &ViewOptions::default());

// Lo que hay que traer de la base de datos.
let (desde, hasta) = rango.query(calendario.clock(), &ViewOptions::default());

let reunidos = calendario.collect(eventos, rango.render)?;
let calendario = calendario.page(&rango, &reunidos);
Ok(inertia::render("Agenda", props! { calendario }))
```

```vue
<script setup lang="ts">
import { KoreCalendar } from '@kore-ui/calendar-vue';
import { useCalendarVisit, type KoreCalendarPage } from '@kore-ui/calendar-vue/inertia';

const props = defineProps<{ calendario: KoreCalendarPage }>();
const calendario = useCalendarVisit(() => props.calendario, { only: ['calendario'] });
</script>

<template>
    <KoreCalendar v-bind="calendario" />
</template>
```

La vista y la fecha van en la dirección (`?view=week&date=2026-10-12`): se pueden guardar, recargar y volver atrás. La rejilla cambia al pulsar y los eventos entran cuando llegan. En Rust, `"week".parse::<View>()` y `"2026-10-12".parse::<Marker>()` leen los parámetros.

Si cambias `firstDay`, `hiddenDays`, `fixedWeeks` o `weekNumbers`, pon lo mismo en `ViewOptions`, o el servidor traerá otros días.

| Opción de `useCalendarVisit` | |
|---|---|
| `only` | Las props que se vuelven a pedir. Sin ellas, todas |
| `viewParam`, `dateParam` | Cómo se llaman en la dirección. `view` y `date` |
| `mobileView` | La vista con la que se abre en una pantalla estrecha, si la dirección no dice otra |
| `visit` | Lo demás que admite `router.get` |

## Eventos

| Campo | |
|---|---|
| `id`, `title`, `start` | Obligatorios. `2026-10-12` o `2026-10-12 09:00` |
| `end` | Sin él, una hora, o un día si es de día completo |
| `allDay` | Sin decirlo, lo es si empieza y acaba en días sin hora |
| `key` | Única por fecha. La pone Rust en las series |
| `resourceIds` | A qué recursos pertenece |
| `color` | Un token (`primary`, `success`, `chart-1` a `chart-8`…) o un color CSS. Sin él, el de su recurso |
| `url` | Se pinta como enlace. Solo relativas, `http`, `https`, `mailto` y `tel` |
| `display` | `background` tiñe su hueco y no ocupa sitio; `none` no se pinta; `block` y `list-item` fijan el aspecto en el mes |
| `conflictsWith` | Las claves de los que se le solapan. Lo pone Rust |
| `meta` | Lo que quieras; llega al slot y a `event-click` |

Uno que no se entiende se salta, con un aviso en desarrollo.

## Recursos

`{ id, title, group, color, order, parentId, businessHours, meta }`. Las vistas por recurso y los cronogramas solo se ofrecen si hay alguno. `group` los junta en grupos que se pliegan y `parentId` los sangra.

Con más de 100 filas (`virtualizeAfter`), el cronograma solo pinta las que se ven.

## Props

| Prop | De fábrica | |
|---|---|---|
| `views` | las nueve | Las que se pueden elegir, en ese orden |
| `mobileView` | — | Con cuál se abre en una pantalla estrecha |
| `now`, `timezone` | — | La hora al pintar la página y la zona del reloj. Los manda Rust |
| `businessHours` | siempre abierto | `true`, `{ daysOfWeek, startTime, endTime }` o una lista. Oscurece lo cerrado |
| `loading`, `truncated` | `false` | Está pidiendo; faltan fechas de una serie |
| `toolbar` | `true` | |
| `locale` | el de kore-ui | `es`, `en-US`. Las fechas salen en cualquier idioma; los textos, en español o inglés |
| `formats` | | Opciones de `Intl.DateTimeFormat`: `monthTitle`, `weekTitle`, `dayTitle`, `dayHeader`, `dayLong`, `weekday`, `dayNumber`, `time` |
| `firstDay` | el de kore-ui | 0 es domingo |
| `hiddenDays` | `[]` | `[0, 6]` quita el fin de semana |
| `weekNumbers` | `false` | `true` o `'iso'`, o `'january'` |
| `maxEvents`, `maxEventRows` | — | Por día, en el mes. El resto va en «+N más» |
| `fixedWeeks`, `showNonCurrentDates` | `true` | Siempre seis semanas; eventos en los días de relleno |
| `slotMinutes` | `30` | |
| `slotMinTime`, `slotMaxTime` | `00:00`, `24:00` | Puede pasar de las 24: `26:00` |
| `scrollTime` | `08:00` | Dónde se abre si no se ve la hora actual |
| `eventMinMinutes`, `eventShortMinutes` | `15`, `30` | Lo que ocupa como poco; hasta cuándo va en una línea |
| `nextDayThreshold` | `00:00` | Lo que acaba antes de esta hora no ocupa el día siguiente |
| `defaultMinutes`, `defaultAllDayDays` | `60`, `1` | Lo que dura un evento sin final |
| `allDayMaxRows` | `5` | |
| `slotEventOverlap`, `maxStack` | `true`, — | Se montan un poco; cuántos lado a lado |
| `datesAboveResources` | `false` | |
| `timelineSlotMinutes` | 60 y 1440 | Un número, o uno por vista |
| `eventOrder` | `start,-duration,allDay,title` | Un campo desconocido se busca en `meta` |
| `eventOrderStrict` | `false` | |
| `nowIndicator` | `true` | |
| `highlightConflicts` | `false` | Marca los que se solapan |

Para toda la aplicación, con la misma forma y los textos que quieras cambiar:

```ts
app.use(createKoreCalendar({ hiddenDays: [0], messages: { today: 'Ahora' } }));
```

## Eventos y slots

- `event-click` (evento, nativo): solo si lo escuchas se pueden pulsar los eventos, también con Intro y Espacio. Los que llevan `url` navegan.
- `range-change` (`{ view, date, start, end }`).
- Slot `event`: `{ event, time, look }`. `look` es `bar`, `dot`, `timed` o `list`.
- Slot `resource`: `{ resource, depth }`, la cabecera de una fila del cronograma.
- Slot `toolbar`: `{ title, view, views, previous, today, next, setView }`; `actions` añade botones a la de fábrica.
- Slot `empty`: la agenda sin eventos.
- Con una `ref`: `previous()`, `next()` y `today()`.

## Teclado

La rejilla es una sola parada del tabulador. Las flechas, Inicio y Fin mueven por los días; Re Pág y Av Pág cambian de periodo, y la T vuelve a hoy.

## Aspecto

| Token | De fábrica |
|---|---|
| `--kore-calendar-max-height` | `44rem`. `none` quita el desplazamiento propio |
| `--kore-calendar-slot-height` | `2.5rem` |
| `--kore-calendar-event-height` | `1.5rem` |
| `--kore-calendar-column-min` | `4.5rem` |
| `--kore-calendar-resource-width` | `12rem`, y `-narrow` si es estrecho |
| `--kore-calendar-timeline-slot-min`, `-row-min` | `4.5rem`, `2.5rem` |
| `--kore-calendar-today`, `-now`, `-non-business`, `-other-month` | colores |
