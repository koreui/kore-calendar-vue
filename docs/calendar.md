# KoreCalendar

Calendario con nueve vistas: mes, semana, día, agenda, dos por recurso (salas, personas, vehículos) y tres cronogramas. De fábrica es de solo lectura; con `rules` los eventos se mueven, se estiran y se crean, y con `form` se editan en un formulario.

## Instalación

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

Necesita `createKoreUi()` de `@kore-ui/vue`, del que toma los colores, el idioma y el enlace de Inertia. Si los eventos se pueden cambiar, el layout necesita además `<KoreToaster />`, donde salen los avisos.

## Uso básico

```vue
<script setup lang="ts">
import { KoreCalendar, type KoreCalendarEvent } from '@kore-ui/calendar-vue';

const eventos: KoreCalendarEvent[] = [
    { id: 1, title: 'Daily', start: '2026-10-12 09:00', end: '2026-10-12 09:15' },
    { id: 2, title: 'Feria', start: '2026-10-13', end: '2026-10-16', color: 'chart-3' },
];
</script>

<template>
    <KoreCalendar :events="eventos" />
</template>
```

Las horas son **de pared**, sin zona, y se pintan tal como llegan. `end` no entra: la feria acaba el 15.

La vista y la fecha se siguen con `v-model:view` y `v-model:date` (`2026-10-12`). Son opcionales. Para pedir solo los eventos que se ven, escucha `range-change`, que salta al montar y cada vez que se ven otros días:

```vue
<KoreCalendar :events="eventos" @range-change="({ start, end }) => pedir(start, end)" />
```

## Vistas

| Vista | Qué enseña |
|---|---|
| `month` | El mes, un día por celda. Lo que no cabe va en «+N más» |
| `week` | La semana por horas |
| `day` | Un día por horas |
| `list` | La agenda: los eventos en lista, por días |
| `resource-week` | La semana por horas, con una columna por recurso y día |
| `resource-day` | Un día por horas, con una columna por recurso |
| `timeline-day` | Cronograma de un día: una fila por recurso y las horas a lo ancho |
| `timeline-week` | Cronograma de una semana |
| `timeline-month` | Cronograma de un mes |

`views` dice cuáles se pueden elegir y en qué orden. Las que son por recurso solo salen si hay recursos.

## Con Rust e Inertia

Las zonas horarias, las repeticiones y las reglas las calcula el crate `kore-calendar-core`:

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

Opciones de `useCalendarVisit()`:

| Opción | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `only` | `string[]` | todas | Las props de la página que se vuelven a pedir |
| `viewParam` | `string` | `view` | Cómo se llama la vista en la dirección. Con dos calendarios en la página, cada uno el suyo |
| `dateParam` | `string` | `date` | Cómo se llama la fecha |
| `mobileView` | `KoreCalendarView` | — | La vista con la que se abre en una pantalla estrecha, si la dirección no dice otra |
| `action` | `string` | — | La ruta que guarda los cambios. Ver [Guardar en Rust](#guardar-en-rust) |
| `visit` | `object` | — | Lo demás que admite `router.get` |

## Eventos

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | `string \| number` | Obligatorio |
| `title` | `string` | Obligatorio. Vacío, sale «(Sin título)» |
| `start` | `string` | Obligatorio. `2026-10-12` o `2026-10-12 09:00` |
| `end` | `string` | No entra. Sin él, una hora, o un día si es de día completo |
| `allDay` | `boolean` | De día completo. Sin decirlo, lo es si empieza y acaba en días sin hora |
| `resourceIds` | `(string \| number)[]` | A qué [recursos](#recursos) pertenece |
| `color` | `string` | Ver [Color de los eventos](#color-de-los-eventos) |
| `url` | `string` | Se pinta como enlace. Solo relativas, `http`, `https`, `mailto` y `tel` |
| `display` | `string` | `auto` de fábrica. `background` tiñe su hueco y no ocupa sitio (en las vistas por días, solo si los cubre enteros); `none` no se pinta; `block` y `list-item` fijan el aspecto en el mes |
| `canMove` | `boolean` | Si se puede mover, digan lo que digan las reglas |
| `canResize` | `boolean` | Si se puede cambiar su duración |
| `canEdit` | `boolean` | Si se puede editar y eliminar |
| `overlap` | `boolean` | `false`: no admite otro encima |
| `groupId` | `string \| number` | Los del mismo grupo se pueden solapar entre sí |
| `meta` | cualquiera | Lo que quieras. Llega al slot `event` y a `event-click` |
| `key` | `string` | Única por fecha. La pone Rust en las series |
| `recurring` | `boolean` | Es una fecha de una serie. Lo pone Rust |
| `seriesId` | `string \| number` | De qué serie salió, si es una fecha cambiada. Lo pone Rust |
| `hasEnd` | `boolean` | `false`: su `end` es el que se le supone. Lo pone Rust |
| `conflictsWith` | `string[]` | Las claves de los eventos que se le solapan, o de los primeros. Las pone Rust con `Calendar::highlight_conflicts()` |
| `conflictCount` | `number` | Cuántos se le solapan, si en `conflictsWith` no van todos |

Un evento que no se entiende se salta, con un aviso en desarrollo.

### Color de los eventos

`color` es un token (`primary`, `secondary`, `accent`, `success`, `warning`, `destructive`, `info`, `muted` o de `chart-1` a `chart-8`) o un color CSS. Sin él, el evento lleva el de su recurso y, si no tiene, el primario.

### Pintar el evento a tu manera

El slot `event` pinta lo de dentro, en todas las vistas. `look` dice dónde está: `bar`, `dot`, `timed` o `list`.

```vue
<KoreCalendar :events="eventos">
    <template #event="{ event, time }">
        <strong>{{ event.title }}</strong> {{ time }}
    </template>
</KoreCalendar>
```

## Eventos recurrentes

Las fechas de una serie las calcula Rust, y llegan al navegador como eventos sueltos con `recurring: true`:

```rust
CalendarEvent::new(1, "Daily", "2026-10-01 09:00".parse::<When>()?)
    .end("2026-10-01 09:15".parse::<When>()?)
    .repeats("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")
```

Al cambiar una fecha se pregunta si el cambio es para esa, para las siguientes o para todas. Con «todas», solo pasa a la serie lo que se ha cambiado: una fecha con su propio título no se lo pone a las demás. Sin `action`, el calendario aplica lo mismo a las fechas de la serie que tiene en la lista.

## Recursos

```vue
<KoreCalendar :events="eventos" :resources="[{ id: 1, title: 'Sala Norte' }]" view="resource-day" />
```

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | `string \| number` | Obligatorio. Es lo que va en `resourceIds` |
| `title` | `string` | Obligatorio |
| `group` | `string` | Los del mismo grupo van juntos. En el cronograma, el grupo se pliega |
| `parentId` | `string \| number` | El recurso del que cuelga: sale debajo de él, sangrado |
| `order` | `number` | Los que lo tienen van delante. El resto, por título |
| `color` | `string` | El de sus eventos, si no dicen otro |
| `businessHours` | como la prop | Su horario, en vez del horario del calendario |
| `meta` | cualquiera | Lo que quieras. Llega al slot `resource` |

En un cronograma por días, cada evento ocupa los suyos enteros. Por horas, mide lo que dura, y si es corto lleva el nombre al lado. Con más de 100 filas (`virtualizeAfter`), solo se pintan las que se ven.

## Horario laboral y disponibilidad

`business-hours` oscurece lo que queda fuera. `true` es de lunes a viernes, de 9 a 17:

```vue
<KoreCalendar
    :events="eventos"
    :business-hours="[
        { daysOfWeek: [1, 2, 3, 4], startTime: '09:00', endTime: '18:00' },
        { daysOfWeek: [5], startTime: '09:00', endTime: '14:00' },
    ]"
/>
```

0 es domingo. Un turno de noche acaba pasadas las 24:00: `endTime: '26:00'`. Para que no se pueda mover ni crear nada fuera, `rules.withinHours` y `rules.createWithinHours`.

Con `highlight-conflicts`, los eventos que llevan `conflictsWith` salen marcados con un icono y con un texto para los lectores de pantalla.

## Mover, estirar y elegir un hueco

En el navegador basta con decir qué se puede y recoger los eventos nuevos:

```vue
<KoreCalendar v-model:events="eventos" :rules="{ editable: true, creatable: true }" @select="crear" />
```

| Regla | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `editable` | `boolean` | `false` | Mover, cambiar la duración y, con `form`, editar y eliminar |
| `creatable` | `boolean` | `false` | Elegir un hueco: emite `select` y, con `form`, abre el formulario |
| `resourceEditable` | `boolean` | `true` | Pasar un evento de un recurso a otro |
| `snapMinutes` | `number` | `slotMinutes` | A qué se ajusta lo que se arrastra |
| `snapOffsetMinutes` | `number` | `slotMinTime` | Desde dónde se cuentan esos pasos, en minutos desde medianoche. Con Rust llega de `Rules::slot_min`: si la rejilla no empieza en un paso (`08:15` con pasos de 30), ponlo también allí |
| `keepDuration` | `boolean` | `false` | Conservar la duración al pasar de día completo a con hora, y al revés |
| `overlap` | `boolean` | `true` | Dejar un evento encima de otro |
| `createOverlap` | `boolean` | `true` | Crear uno encima de otro |
| `withinHours` | `boolean` | `false` | Mover y estirar solo dentro del horario |
| `createWithinHours` | `boolean` | `false` | Crear solo dentro del horario |
| `validFrom` | `string` | — | Nada puede empezar antes |
| `validUntil` | `string` | — | Nada puede acabar después |

- **Ratón:** arrastrar mueve, los bordes estiran y arrastrar en un hueco lo elige. Escape o soltar fuera del calendario cancela. Cerca del borde, la rejilla se desplaza.
- **Dedo:** hay que mantener pulsado; deslizar desplaza la página.
- **Teclado:** ver [Teclado](#teclado).

### Guardar los cambios

`action` recibe cada cambio y lo guarda donde quieras:

```ts
const guardar = ({ event, start, end, resourceIds }: KoreCalendarChange) =>
    api.patch(`/citas/${event.id}`, { start, end, resourceIds });
```

El evento se ve ya en su destino, atenuado. Si la promesa falla, vuelve a donde estaba y un aviso dice el mensaje del error. Varios seguidos se guardan de uno en uno. Si `action` escribe en la lista lo que dijo el servidor, eso es lo que queda. Con un `AbortError`, el evento vuelve sin decir que ha fallado: es para cuando no se sabe si llegó.

El cambio lleva `type` (`move`, `resize`, `create`, `edit`, `delete` o `undo`), `event` (como estaba), `start`, `end`, `allDay`, `resourceIds`, `title`, `color` y `request`, que es lo que lee Rust.

### Guardar en Rust

Con `action` en `useCalendarVisit()`, el gesto va por POST a esa ruta, con la vista y la fecha en la dirección. Las reglas llegan en la página: `Calendar::new(reloj).rules(Rules { editable: true, ..Rules::default() })`.

```rust
pub async fn store(Query(consulta): Query<Consulta>, request: laravel::http::Request) -> laravel::Result<Redirect> {
    let Ok(gesto) = serde_json::from_value::<kore_calendar_core::Request>(request.json()?) else {
        invalid!(evento => Rejection::Invalid.to_json());
    };
    // Los días que se ven y los de destino: solo eventos que este usuario pueda ver.
    let dias = match gesto.range(rango.data()) { /* … */ };
    let reunidos = calendario.collect(eventos_entre(dias).await?, dias)?;

    match calendario.apply(&reunidos.instances, &gesto) {
        Ok(Outcome::Save(cambio)) => { /* guarda calendario.steps(&cambio, &familia)? en una transacción */ }
        Ok(_) => {}
        Err(rechazo) => invalid!(evento => rechazo.to_json()),
    }
    Ok(Redirect::back())
}
```

El navegador adelanta la respuesta con las mismas reglas, pero **decide Rust**. Un rechazo con `to_json()` se traduce al idioma del calendario; cualquier otro mensaje de validación se enseña tal cual. Si se corta la conexión, se vuelven a pedir los eventos y se avisa de que puede haberse guardado.

### Deshacer

`undoable` ofrece «Deshacer» en el aviso del último cambio. En las series no: el aviso dice qué se ha movido. Se quita al hacer otro cambio y al desmontar el calendario.

En Rust, guarda `cambio.undo()` en la sesión y aplícalo con `Calendar::restore` cuando llegue `Request::Undo { id }`: si lo guardado es de otro evento, lo rechaza.

## Crear y editar eventos

```vue
<KoreCalendar v-model:events="eventos" :rules="{ editable: true, creatable: true }" form />
```

Con `form`, pulsar un evento abre su formulario para editarlo o eliminarlo. Elegir un hueco abre el de uno nuevo, igual que el botón «Nuevo evento» de la barra. Lo que se puede hacer lo dicen las reglas: un evento con `canMove: false` se abre con las fechas apagadas. Sigue abierto, con lo escrito, hasta que `action` termina bien.

- En los de día completo, la fecha de fin que se ve es el último día que ocupan. En el cambio, `end` sigue sin entrar.
- El título admite 255 caracteres.
- Con `timezone`, no se admite una hora que se salte el cambio de hora de ese día.
- Si `event-click` llama a `preventDefault()` en el evento del navegador, el formulario no se abre.

`:form="{ repeat: true }"` añade «Repetir» (cada día, de lunes a viernes, cada semana, mes o año) y «Hasta». Las fechas las calcula Rust: sin servidor no se repite nada. «De lunes a viernes» no puede empezar en fin de semana. Una serie ya creada no cambia de repetición desde aquí.

### Más campos

Van en el slot `form`. Lo que se escriba en `meta` llega en el cambio:

```vue
<KoreCalendar v-bind="calendario" form>
    <template #form="{ meta }">
        <KoreTextarea v-model="meta.notas" name="meta.notas" label="Notas" />
    </template>
</KoreCalendar>
```

Un error de validación sale en el campo de su `name`: `title`, `start`, `start_time`, `end`, `end_time`, `until`, `resourceId`, `color` o el tuyo. El de un campo que no está a la vista sale arriba. En Rust, **`meta` llega sin comprobar**: valídalo antes de aplicar el gesto.

```rust
if let Request::Create { draft } | Request::Edit { draft, .. } = &gesto
    && let Some(meta) = &draft.meta
    && meta["notas"].as_str().is_some_and(|notas| notas.chars().count() > 500)
{
    invalid!("meta.notas" => "Demasiado largo.");
}
```

### Abrirlo desde fuera

Con una `ref`, `create()` abre uno nuevo en la próxima hora, `create({ start: '2026-10-12 09:00' })` en otra, y `edit(id)`, uno de los que se ven.

```vue
<script setup lang="ts">
import { KoreCalendar, type KoreCalendarEvent } from '@kore-ui/calendar-vue';
import { KoreButton } from '@kore-ui/vue';
import { ref, useTemplateRef } from 'vue';

const eventos = ref<KoreCalendarEvent[]>([]);
const calendario = useTemplateRef('calendario');
</script>

<template>
    <KoreButton label="Nueva cita" @click="calendario?.create()" />
    <KoreCalendar ref="calendario" v-model:events="eventos" :rules="{ creatable: true }" form />
</template>
```

## Pantallas estrechas

`mobile-view` es la vista con la que se abre en una pantalla estrecha; `list` o `day` son las que mejor caben. El usuario puede cambiarla. La barra pasa a una lista desplegable de vistas, y las columnas que no caben se desplazan de lado.

## Configuración

Todos los [ajustes](#ajustes) se pueden dar una vez para toda la aplicación con `createKoreCalendar()`, y también los textos que quieras cambiar. Lo que diga la etiqueta manda.

```ts
import { createKoreCalendar } from '@kore-ui/calendar-vue';

app.use(createKoreCalendar({ hiddenDays: [0], messages: { today: 'Ahora' } }));
```

Es opcional. Los textos están en español e inglés, según `locale`. Las fechas salen en cualquier idioma: las escribe `Intl`, y en algunos idiomas los nombres cambian de un navegador a otro («Sept», «Sep»). Vue lo corrige al cargar.

## Props

| Prop | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `v-model:events` | `KoreCalendarEvent[]` | `[]` | [Los eventos](#eventos). Sin `v-model`, `:events` |
| `resources` | `KoreCalendarResource[]` | `[]` | [Los recursos](#recursos) |
| `v-model:view` | `KoreCalendarView` | `month` | [La vista](#vistas). Si `month` no está en `views`, la primera |
| `v-model:date` | `string` | hoy | Una fecha de lo que se ve: `2026-10-12` |
| `businessHours` | `boolean \| KoreBusinessHoursBlock \| KoreBusinessHoursBlock[]` | `false` | [El horario](#horario-laboral-y-disponibilidad). `false`, siempre abierto |
| `rules` | `KoreCalendarRules` | `{}` | [Qué se puede cambiar](#mover-estirar-y-elegir-un-hueco) |
| `form` | `boolean \| { repeat?: boolean }` | `false` | [El formulario](#crear-y-editar-eventos) |
| `action` | `(cambio) => unknown` | — | [Guarda un cambio](#guardar-los-cambios) |
| `undoable` | `boolean` | `false` | Ofrece [deshacer](#deshacer) |
| `timezone` | `string` | la del navegador | Solo para saber qué hora es: las horas de los eventos ya vienen en ella. La manda Rust |
| `now` | `string` | — | La hora al pintar la página, `2026-10-12 09:00`. La manda Rust |
| `loading` | `boolean` | `false` | Se están pidiendo eventos |
| `truncated` | `boolean` | `false` | Faltan fechas de alguna serie: se dice sobre la rejilla. Lo manda Rust |
| `toolbar` | `boolean` | `true` | La barra con el título y las vistas |

### Ajustes

Los mismos que admite `createKoreCalendar()`.

| Prop | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `views` | `KoreCalendarView[]` | las nueve | Las vistas que se pueden elegir, en ese orden |
| `mobileView` | `KoreCalendarView \| null` | `null` | Con cuál se abre en una pantalla estrecha |
| `locale` | `string` | el de `createKoreUi()` | `es`, `en-US` |
| `formats` | `Partial<KoreCalendarFormats>` | `{}` | Opciones de `Intl.DateTimeFormat` para `monthTitle`, `weekTitle`, `dayTitle`, `dayHeader`, `dayLong`, `weekday`, `dayNumber` y `time` |
| `firstDay` | `number` | el de `createKoreUi()` | Primer día de la semana. 0 es domingo |
| `hiddenDays` | `number[]` | `[]` | Los días que no se enseñan. `[0, 6]` quita el fin de semana |
| `weekNumbers` | `boolean \| 'iso' \| 'january'` | `false` | El número de cada semana en el mes. `true` es `iso`; con `january`, la 1 es la del 1 de enero |
| `maxEvents` | `number \| null` | `null` | Eventos por día en el mes. El resto, en «+N más» |
| `maxEventRows` | `number \| null` | `null` | Lo mismo, contando la línea de «+N más» |
| `fixedWeeks` | `boolean` | `true` | El mes ocupa siempre seis semanas |
| `showNonCurrentDates` | `boolean` | `true` | Los eventos en los días de relleno del mes |
| `slotMinutes` | `number` | `30` | Lo que dura cada ranura de una vista por horas |
| `slotMinTime` | `string` | `00:00` | La primera hora que se ve |
| `slotMaxTime` | `string` | `24:00` | La última. Puede pasar de las 24: `26:00`. En Rust, `ViewOptions::overflow` con esos segundos de más |
| `scrollTime` | `string` | `08:00` | Dónde se abre una vista por horas si no se ve la hora actual |
| `eventMinMinutes` | `number` | `15` | Minutos que ocupa como poco un evento |
| `eventShortMinutes` | `number` | `30` | Hasta cuántos minutos va en una sola línea |
| `nextDayThreshold` | `string` | `00:00` | Lo que acaba de madrugada antes de esta hora no ocupa el día siguiente. En un cronograma por días, lo que dura menos de 24 horas solo ocupa el día en que empieza |
| `defaultMinutes` | `number` | `60` | Lo que dura un evento sin final |
| `defaultAllDayDays` | `number` | `1` | Lo mismo, en días, si es de día completo |
| `allDayMaxRows` | `number \| null` | `5` | Filas de eventos de día completo sobre las horas |
| `slotEventOverlap` | `boolean` | `true` | Los que coinciden se montan un poco unos sobre otros |
| `maxStack` | `number \| 'auto' \| null` | `auto` | Cuántos van lado a lado; el resto, en «+N más». `auto`, los que se puedan leer; `null`, todos |
| `showUnassigned` | `boolean` | `true` | Por recurso, una columna o fila «Sin recurso» si hay eventos sin ninguno, o con uno que no existe |
| `datesAboveResources` | `boolean` | `false` | Por recurso, la fecha arriba y los recursos debajo |
| `timelineSlotMinutes` | `number \| Record<vista, number>` | `60` por día; `1440` por semana y mes | La ranura de los cronogramas. Un número vale para todos |
| `virtualizeAfter` | `number` | `100` | A partir de cuántas filas el cronograma solo pinta las que se ven |
| `eventOrder` | `string` | `start,-duration,allDay,title` | Quién va antes. Campos separados por comas; con `-`, al revés. Uno desconocido se busca en `meta` |
| `eventOrderStrict` | `boolean` | `false` | Ese orden manda también al colocar, aunque queden huecos |
| `nowIndicator` | `boolean` | `true` | La línea de la hora actual |
| `highlightConflicts` | `boolean` | `false` | Marca los eventos que llevan `conflictsWith` |

Una hora o una regla mal escrita lanza un error al pintar, y también un `slotMaxTime` que no sea posterior a `slotMinTime`.

## Slots

| Slot | Recibe | Descripción |
|---|---|---|
| `event` | `{ event, time, look }` | [Lo de dentro de un evento](#pintar-el-evento-a-tu-manera) |
| `resource` | `{ resource, depth }` | La cabecera de una fila del cronograma |
| `toolbar` | `{ title, view, views, previous, today, next, setView }` | La barra entera |
| `actions` | — | Botones para la barra de fábrica |
| `empty` | — | La agenda sin eventos |
| `form` | `{ meta, event }` | [Más campos](#más-campos) en el formulario. `event` es `null` si es nuevo |

## Eventos que emite

| Evento | Datos | Descripción |
|---|---|---|
| `event-click` | `evento, nativo` | Se ha pulsado un evento. Solo se pueden pulsar si lo escuchas o con `form`. Los que llevan `url` navegan |
| `range-change` | `{ view, date, start, end }` | Los días que hay que pedir, al montar y al cambiar. `end` no entra. Con `slotMaxTime` pasadas las 24:00 incluye el siguiente |
| `select` | `{ start, end, allDay, resourceId }` | Se ha elegido un hueco. `end` no entra |
| `change` | `KoreCalendarChange` | Un cambio ya guardado |
| `action-error` | `error, KoreCalendarChange` | `action` ha fallado |
| `update:events` | `KoreCalendarEvent[]` | La lista con el cambio hecho |
| `update:view` | `KoreCalendarView` | Se ha elegido otra vista |
| `update:date` | `string` | Se ha ido a otra fecha |

## Métodos

Con una `ref` al componente:

| Método | Descripción |
|---|---|
| `previous()` | Va al periodo anterior |
| `next()` | Va al siguiente |
| `today()` | Va a hoy |
| `create(inicio?)` | Abre el formulario de uno nuevo |
| `edit(id)` | Abre el formulario de uno que se ve |

## Teclado

La rejilla es una sola parada del tabulador.

| Tecla | Qué hace |
|---|---|
| `←` `→` `↑` `↓` | Recorren los días |
| `Inicio` `Fin` | Primer y último día de la fila |
| `Re Pág` `Av Pág` | Periodo anterior y siguiente |
| `T` | Hoy |
| `Intro` | Sobre un evento, lo abre. Sobre un día, lo elige, con `rules.creatable` |
| `Espacio` | Agarra el evento. Si no se puede cambiar, lo abre |

Con un evento agarrado:

| Tecla | Qué hace |
|---|---|
| `←` `→` `↑` `↓` | Lo mueven, también a otro recurso en las vistas por recurso. Si solo se puede estirar, cambian el final |
| `Mayús` y flechas | Cambian el final |
| `Intro` o `Espacio` | Lo sueltan y guardan |
| `Escape` o `Tab` | Lo dejan donde estaba |

## Accesibilidad

- La rejilla es una tabla para los lectores de pantalla, y cada evento está en la celda del día en que empieza. Cada día dice su fecha completa, y hoy lleva `aria-current="date"`.
- El título del periodo se anuncia al cambiarlo. Al agarrar, mover y soltar un evento con el teclado se anuncia dónde queda, y si no se puede, por qué.
- «+N más» abre una ventana con todos los eventos del día. Al cerrarla, el foco vuelve al botón.
- Lo que está fuera del horario es decoración y no se lee.
- Lo que se pulsa mide 24 px como poco y 44 con el dedo. Se cambia con `--kore-calendar-target-min` y `--kore-calendar-target-coarse`.
- En escritura de derecha a izquierda, las flechas se invierten.

## Tokens del calendario

Se cambian en tu CSS, después de importar el tema:

```css
:root {
    --kore-calendar-slot-height: 3rem;
}
```

| Token | De fábrica | Descripción |
|---|---|---|
| `--kore-calendar-max-height` | `44rem` | Alto máximo de las vistas por horas y de los cronogramas. `none` quita el desplazamiento propio |
| `--kore-calendar-slot-height` | `2.5rem` | Alto de una ranura |
| `--kore-calendar-event-height` | `1.5rem` | Alto de un evento en el mes y en el cronograma |
| `--kore-calendar-column-min` | `4.5rem` | Ancho mínimo de una columna por horas |
| `--kore-calendar-resource-width` | `12rem` | Ancho de la columna de recursos del cronograma |
| `--kore-calendar-resource-width-narrow` | `7rem` | Lo mismo en estrecho |
| `--kore-calendar-timeline-slot-min` | `6rem` | Ancho mínimo de una ranura del cronograma |
| `--kore-calendar-timeline-row-min` | `2.5rem` | Alto mínimo de una fila del cronograma |
| `--kore-calendar-timeline-group-height` | `2.5rem` | Alto de la fila de un grupo |
| `--kore-calendar-target-min` | `1.5rem` | Lo que mide como poco lo que se pulsa |
| `--kore-calendar-target-coarse` | `2.75rem` | Lo mismo con el dedo |
| `--kore-calendar-today` | el primario al 8 % | Fondo de hoy |
| `--kore-calendar-now` | `var(--kore-destructive)` | La línea de la hora actual |
| `--kore-calendar-non-business` | un gris | Lo que queda fuera del horario |
| `--kore-calendar-other-month` | `var(--kore-muted-fg)` | El número de los días de otro mes |
