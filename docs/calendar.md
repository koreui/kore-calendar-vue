# KoreCalendar

Un calendario con nueve vistas: mes, semana, día, agenda, dos por recurso (salas, personas) y tres cronogramas. De fábrica es de solo lectura; con `rules` los eventos se arrastran, se estiran y se crean, y con `form` se editan en un formulario.

```bash
npm install \
    https://github.com/koreui/kore-ui-vue/releases/download/v0.1.0/kore-ui-vue-0.1.0.tgz \
    https://github.com/koreui/kore-calendar-vue/releases/download/v0.1.0/kore-ui-calendar-vue-0.1.0.tgz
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
let (desde, hasta) = rango.query(calendario.clock());

let reunidos = calendario.collect(eventos, rango.data())?;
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
| `viewParam`, `dateParam` | Cómo se llaman en la dirección. `view` y `date`. Con dos calendarios en la página, cada uno los suyos |
| `mobileView` | La vista con la que se abre en una pantalla estrecha, si la dirección no dice otra |
| `action` | La ruta que guarda los cambios. Ver [Cambiar eventos](#cambiar-eventos) |
| `visit` | Lo demás que admite `router.get` |

## Eventos

| Campo | |
|---|---|
| `id`, `title`, `start` | Obligatorios. `2026-10-12` o `2026-10-12 09:00`. Con el título vacío sale «(Sin título)» |
| `end` | Sin él, una hora, o un día si es de día completo |
| `allDay` | Sin decirlo, lo es si empieza y acaba en días sin hora |
| `key` | Única por fecha. La pone Rust en las series |
| `resourceIds` | A qué recursos pertenece |
| `color` | Un token (`primary`, `success`, `chart-1` a `chart-8`…) o un color CSS. Sin él, el de su recurso |
| `url` | Se pinta como enlace. Solo relativas, `http`, `https`, `mailto` y `tel` |
| `display` | `background` tiñe su hueco y no ocupa sitio (por días, solo si los cubre enteros); `none` no se pinta; `block` y `list-item` fijan el aspecto en el mes |
| `canMove`, `canResize`, `canEdit` | Si se puede mover, estirar o editar este, digan lo que digan las reglas |
| `recurring`, `seriesId` | Es una fecha de una serie, y de cuál salió si se ha cambiado. Los pone Rust |
| `hasEnd` | `false`: su `end` es el que se le supone. Lo pone Rust |
| `overlap` | `false`: no admite otro encima |
| `groupId` | Los del mismo grupo se pueden solapar entre sí |
| `conflictsWith`, `conflictCount` | Las claves de los primeros que se le solapan, y cuántos son si no van todos. Los pone Rust con `Calendar::highlight_conflicts()` |
| `meta` | Lo que quieras; llega al slot y a `event-click` |

Uno que no se entiende se salta, con un aviso en desarrollo.

## Recursos

```vue
<KoreCalendar :events="eventos" :resources="[{ id: 1, title: 'Sala Norte' }]" view="resource-day" />
```

Cada uno es `{ id, title, group, color, order, parentId, businessHours, meta }`, y un evento dice los suyos en `resourceIds`. Las vistas por recurso y los cronogramas solo se ofrecen si hay alguno. `group` los junta en grupos que se pliegan y `parentId` los sangra.

En un cronograma por días, cada evento ocupa enteros los suyos; por horas mide lo que dura, y si es corto lleva el nombre al lado. Donde no caben la hora y el nombre, se queda el nombre. Cada ranura mide como poco lo que ocupa su rótulo. Con más de 100 filas (`virtualizeAfter`), el cronograma solo pinta las que se ven.

## Cambiar eventos

En el navegador basta con decir qué se puede y recoger los eventos nuevos:

```vue
<KoreCalendar v-model:events="eventos" :rules="{ editable: true, creatable: true }" @select="crear" />
```

| Regla | De fábrica | |
|---|---|---|
| `editable` | `false` | Mover, cambiar la duración y, con `form`, editar y eliminar |
| `creatable` | `false` | Elegir un hueco: emite `select` |
| `resourceEditable` | `true` | Pasar de un recurso a otro |
| `snapMinutes` | `slotMinutes` | A qué se ajusta |
| `snapOffsetMinutes` | `slotMinTime` | Desde dónde se cuentan esos pasos, en minutos desde medianoche. Con Rust llega de `Rules::slot_min`: si la rejilla no empieza en un paso (`08:15` con pasos de 30), ponlo también allí |
| `keepDuration` | `false` | Conservar lo que duraba al pasar de día completo a con hora, y al revés |
| `overlap`, `createOverlap` | `true` | Dejar que se solapen |
| `withinHours`, `createWithinHours` | `false` | Solo dentro del horario |
| `validFrom`, `validUntil` | — | Los límites |

Para guardarlo en algún sitio, `action` recibe el cambio. El evento se ve ya en su destino, atenuado; si la promesa falla, vuelve, con el mensaje del error en un aviso. Varios seguidos se guardan de uno en uno. Si `action` escribe en la lista lo que dijo el servidor, eso es lo que queda. Con un `AbortError` el evento vuelve sin decir que ha fallado: es para cuando no se sabe si llegó. `useCalendarVisit` lo hace si se corta la conexión, vuelve a pedir los eventos y avisa.

```ts
const guardar = ({ event, start, end, resourceIds }: KoreCalendarChange) => api.patch(`/citas/${event.id}`, { start, end, resourceIds });
```

`undoable` ofrece «Deshacer» para el último cambio, salvo en las series, donde un aviso dice qué se ha movido. El aviso se quita al hacer otro cambio y al desmontar el calendario.

### Con Rust

`action` en `useCalendarVisit` manda el gesto por POST, con la vista y la fecha en la dirección. Navegar espera a que se guarde, y guardar, a que llegue lo que se ha pedido. Las reglas llegan en la página: `Calendar::new(reloj).rules(Rules { editable: true, ..Rules::default() })`.

```rust
pub async fn store(Query(consulta): Query<Consulta>, request: laravel::http::Request) -> laravel::Result<Redirect> {
    let Ok(gesto) = serde_json::from_value::<kore_calendar_core::Request>(request.json()?) else {
        invalid!(evento => Rejection::Invalid.to_json());
    };
    // Los días que se ven y los de destino: solo eventos que este usuario pueda ver.
    let dias = match gesto.range(rango.render) { /* … */ };
    let reunidos = calendario.collect(eventos_entre(dias).await?, dias)?;

    match calendario.apply(&reunidos.instances, &gesto) {
        Ok(Outcome::Save(cambio)) => { /* guarda calendario.steps(&cambio, &familia)? en una transacción */ }
        Ok(_) => {}
        Err(rechazo) => invalid!(evento => rechazo.to_json()),
    }
    Ok(Redirect::back())
}
```

El navegador adelanta la respuesta con las mismas reglas, pero **decide Rust**. Un rechazo con `to_json()` se traduce al idioma del calendario; cualquier otro mensaje de validación se enseña tal cual.

Para deshacer, guarda `cambio.undo()` en la sesión y aplícalo con `Calendar::restore` cuando llegue `Request::Undo { id }`: si lo guardado es de otro evento, lo rechaza. La demo tiene el controlador completo.

En una fecha de una serie se pregunta antes si el cambio es para esa, para las siguientes o para todas. Con «todas», solo pasa a la serie lo que se ha cambiado: una fecha con su propio título no se lo pone a las demás, y las que se llamaban como la serie se siguen llamando como ella. Sin `action`, el calendario aplica lo mismo a todas las fechas que tiene en la lista.

### Formulario

```vue
<KoreCalendar v-model:events="eventos" :rules="{ editable: true, creatable: true }" form />
```

Con `form`, pulsar un evento lo abre para editarlo o eliminarlo, y elegir un hueco abre el de uno nuevo, igual que el botón «Nuevo evento» de la barra. Lo que se puede hacer lo dicen las reglas: un evento con `canMove: false` se abre con las fechas apagadas. Sigue abierto, con lo escrito, hasta que `action` termina bien.

Con `timezone`, el formulario no admite una hora que se salte el cambio de hora de ese día.

En los de día completo, la fecha de fin que se ve es el último día que ocupan. En el cambio, `end` sigue sin entrar.

`:form="{ repeat: true }"` añade «Repetir» (cada día, de lunes a viernes, cada semana, mes o año) y «Hasta». Las fechas las calcula Rust: sin servidor no se repite nada. «De lunes a viernes» no puede empezar en fin de semana. Una serie ya creada no cambia de repetición desde aquí.

Para más campos, el slot `form`. Lo que se escriba en `meta` llega en el cambio:

```vue
<KoreCalendar v-bind="calendario" form>
    <template #form="{ meta, event }">
        <KoreTextarea v-model="meta.notas" name="meta.notas" label="Notas" />
    </template>
</KoreCalendar>
```

Un error de validación sale en el campo de su `name` (`title`, `start`, `start_time`, `end`, `end_time`, `until`, `resourceId`, `color` o el tuyo); el de un campo que no está a la vista, arriba. Con un `AbortError` dice que no se sabe si se ha guardado. En Rust, **`meta` llega sin comprobar**: valídalo antes de aplicar el gesto.

```rust
if let Request::Create { draft } | Request::Edit { draft, .. } = &gesto
    && let Some(meta) = &draft.meta
    && meta["notas"].as_str().is_some_and(|notas| notas.chars().count() > 500)
{
    invalid!("meta.notas" => "Demasiado largo.");
}
```

Con una `ref` se abre desde fuera: `create({ start: '2026-10-12 09:00' })`, sin nada para la próxima hora, y `edit(id)` para uno de los que se ven. Si `event-click` llama a `preventDefault()`, el formulario no se abre.

### Con ratón, dedo y teclado

- **Ratón:** arrastrar mueve, los bordes estiran y arrastrar en un hueco lo elige. Escape o soltar fuera del calendario cancela. Cerca del borde, la rejilla se desplaza.
- **Dedo:** hay que mantener pulsado; deslizar desplaza la página.
- **Teclado:** Espacio agarra el evento, las flechas lo mueven, Mayúsculas y flechas cambian el final, Intro guarda y Escape cancela. Intro sobre un día lo elige.

## Props

| Prop | De fábrica | |
|---|---|---|
| `events`, `resources` | `[]` | [Eventos](#eventos) y [recursos](#recursos) |
| `view`, `date` | `month`, hoy | Con `v-model`. `month`, `week`, `day`, `list`, `resource-day`, `resource-week`, `timeline-day`, `timeline-week` o `timeline-month` |
| `views` | las nueve | Las que se pueden elegir, en ese orden |
| `mobileView` | — | Con cuál se abre en una pantalla estrecha |
| `rules`, `form`, `action`, `undoable` | — | [Cambiar eventos](#cambiar-eventos) |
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
| `slotMinTime`, `slotMaxTime` | `00:00`, `24:00` | Puede pasar de las 24: `26:00`. En Rust, `ViewOptions::overflow` con esos segundos de más |
| `scrollTime` | `08:00` | Dónde se abre si no se ve la hora actual |
| `eventMinMinutes`, `eventShortMinutes` | `15`, `30` | Lo que ocupa como poco; hasta cuándo va en una línea |
| `nextDayThreshold` | `00:00` | Lo que acaba antes de esta hora no ocupa el día siguiente. En un cronograma por días, lo que dura menos de 24 horas solo ocupa el día en que empieza |
| `defaultMinutes`, `defaultAllDayDays` | `60`, `1` | Lo que dura un evento sin final |
| `allDayMaxRows` | `5` | |
| `slotEventOverlap` | `true` | Los que coinciden se montan un poco |
| `maxStack` | `'auto'` | Cuántos lado a lado; el resto, en «+N más». `'auto'`, los que se puedan leer según el ancho; `null`, todos |
| `showUnassigned` | `true` | En las vistas por recurso, una columna o fila «Sin recurso» si hay eventos sin recurso o con uno que no existe |
| `datesAboveResources` | `false` | |
| `timelineSlotMinutes` | 60 y 1440 | Un número, o uno por vista |
| `eventOrder` | `start,-duration,allDay,title` | Un campo desconocido se busca en `meta` |
| `eventOrderStrict` | `false` | |
| `nowIndicator` | `true` | |
| `highlightConflicts` | `false` | Marca los que llevan `conflictsWith` |

Los nombres de meses y días salen de `Intl`, y en algunos idiomas cambian de un navegador a otro («Sept», «Sep»). Vue lo corrige al cargar.

Para toda la aplicación, con la misma forma y los textos que quieras cambiar:

```ts
app.use(createKoreCalendar({ hiddenDays: [0], messages: { today: 'Ahora' } }));
```

## Eventos y slots

- `event-click` (evento, nativo): solo si lo escuchas, o con `form`, se pueden pulsar los eventos, también con Intro, y con Espacio los que no se mueven. Los que llevan `url` navegan.
- `range-change` (`{ view, date, start, end }`): los días que hay que pedir. Con `slotMaxTime` pasadas las 24:00 incluye el siguiente.
- `update:events`, `change` (ya guardado) y `action-error` (error, cambio).
- `select` (`{ start, end, allDay, resourceId }`): se ha elegido un hueco.
- Slot `event`: `{ event, time, look }`. `look` es `bar`, `dot`, `timed` o `list`.
- Slot `resource`: `{ resource, depth }`, la cabecera de una fila del cronograma.
- Slot `toolbar`: `{ title, view, views, previous, today, next, setView }`; `actions` añade botones a la de fábrica.
- Slot `empty`: la agenda sin eventos.
- Slot `form`: `{ meta, event }`, más campos en el formulario. `event` es `null` si es nuevo.
- Con una `ref`: `previous()`, `next()`, `today()`, `create()` y `edit()`.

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
| `--kore-calendar-timeline-slot-min`, `-row-min` | `6rem`, `2.5rem` |
| `--kore-calendar-today`, `-now`, `-non-business`, `-other-month` | colores |
