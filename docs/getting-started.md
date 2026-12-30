# Calendar

Calendario con nueve vistas: mes, semana, día, agenda, dos por recurso (salas, personas, vehículos) y tres cronogramas. De fábrica es de solo lectura; con `rules` los eventos se mueven, se estiran y se crean, y con `form` se editan en un formulario.

## Instalación

```bash
npm install \
    https://github.com/koreui/kore-ui-vue/releases/download/v0.1.1/kore-ui-vue-0.1.1.tgz \
    https://github.com/koreui/kore-calendar-vue/releases/download/v0.1.1/kore-ui-calendar-vue-0.1.1.tgz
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
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

#[laravel::query]
pub struct Consulta {
    view: Option<String>,
    date: Option<String>,
}

impl Consulta {
    /// Lo que se ve. Si la dirección no lo dice, el mes de hoy.
    fn rango(self, calendario: &Calendar) -> ViewRange {
        let vista = self.view.and_then(|vista| vista.parse::<View>().ok()).unwrap_or_default();
        let fecha = self.date.and_then(|fecha| fecha.parse::<Marker>().ok()).unwrap_or_else(|| calendario.clock().now());

        ViewRange::new(vista, fecha, &ViewOptions::default())
    }
}

fn calendario() -> laravel::Result<Calendar> {
    Ok(Calendar::new(WallClock::new("Europe/Madrid")?))
}

pub async fn index(Query(consulta): Query<Consulta>) -> laravel::Result<Page> {
    let calendario = calendario()?;
    let rango = consulta.rango(&calendario);

    // Lo que hay que traer de la base de datos, y solo lo que este usuario puede ver.
    let (desde, hasta) = rango.query(calendario.clock());
    let reunidos = calendario.collect(eventos_entre(desde, hasta).await?, rango.data())?;
    let calendario = calendario.page(&rango, &reunidos);

    Ok(inertia::render("Agenda", props! { calendario }))
}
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

La vista y la fecha van en la dirección (`?view=week&date=2026-10-12`): se pueden guardar, recargar y volver atrás. La rejilla cambia al pulsar y los eventos entran cuando llegan.

Si cambias `firstDay`, `hiddenDays`, `fixedWeeks` o `weekNumbers`, pon lo mismo en `ViewOptions`, o el servidor traerá otros días.

Opciones de `useCalendarVisit()`:

| Opción | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `only` | `string[]` | todas | Las props de la página que se vuelven a pedir |
| `viewParam` | `string` | `view` | Cómo se llama la vista en la dirección. Con dos calendarios en la página, cada uno el suyo |
| `dateParam` | `string` | `date` | Cómo se llama la fecha |
| `mobileView` | `KoreCalendarView` | — | La vista con la que se abre en una pantalla estrecha, si la dirección no dice otra |
| `action` | `string` | — | La ruta que guarda los cambios. Ver [Guardar en Rust](kore-calendar.md#guardar-en-rust) |
| `visit` | `object` | — | Lo demás que admite `router.get` |

El crate se instala desde su repositorio, y aún no está en crates.io:

```toml
[dependencies]
kore-calendar-core = { git = "https://github.com/koreui/kore-calendar-core-rust", tag = "v0.1.0" }
```

Las zonas horarias salen del sistema. Una imagen de Docker mínima no las trae: instala `tzdata`.

## Eventos

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | `string \| number` | Obligatorio |
| `title` | `string` | Obligatorio. Vacío, sale «(Sin título)» |
| `start` | `string` | Obligatorio. `2026-10-12` o `2026-10-12 09:00` |
| `end` | `string` | No entra. Sin él, una hora, o un día si es de día completo |
| `allDay` | `boolean` | De día completo. Sin decirlo, lo es si empieza y acaba en días sin hora |
| `resourceIds` | `(string \| number)[]` | A qué [recursos](#recursos) pertenece |
| `color` | `string` | Ver [Color de los eventos](theming.md#color-de-los-eventos) |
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

## Eventos recurrentes

Las fechas de una serie las calcula Rust, y llegan al navegador como eventos sueltos con `recurring: true`:

```rust
let daily = CalendarEvent::new(1, "Daily", "2026-10-01 09:00".parse::<When>()?)
    .end("2026-10-01 09:15".parse::<When>()?)
    .repeats("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")
    // Sin la del día 12.
    .except(["2026-10-12".parse::<When>()?]);
```

Una fecha distinta de las demás es otro evento, que dice a cuál sustituye:

```rust
// La del día 14 es a las 10.
let cambiada = CalendarEvent::new(2, "Daily", "2026-10-14 10:00".parse::<When>()?)
    .replaces(1, "2026-10-14 09:00".parse::<When>()?);
```

Qué pasa al mover o editar una fecha, en [Cambiar una serie](kore-calendar.md#cambiar-una-serie).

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

### Recursos y horario en Rust

Con Rust, los recursos, el horario y las reglas se dicen una vez en `Calendar`, y llegan al navegador con la página:

```rust
let salas = ResourceSet::new([
    CalendarResource::new("norte", "Sala Norte").group("Planta 1").color("chart-2"),
    CalendarResource::new("taller", "Taller").hours(BusinessHours::always().open(&[2, 3], "10:00", "14:00")?),
])?;

let calendario = Calendar::new(WallClock::new("Europe/Madrid")?)
    .rules(Rules { editable: true, creatable: true, overlap: false, ..Rules::default() })
    .resources(salas)
    .hours(BusinessHours::weekdays("09:00", "18:00")?)
    .highlight_conflicts();
```

`highlight_conflicts()` calcula qué eventos se solapan. Para verlos marcados hace falta además la prop `highlight-conflicts`.

## Siguientes pasos

- [KoreCalendar](kore-calendar.md): mover, crear y guardar eventos, y todas las props.
- [Configuración](configuration.md): los ajustes de cada vista, los formatos y los textos.
- [Tema](theming.md), [Accesibilidad](accessibility.md) e [iCalendar](ical.md).
