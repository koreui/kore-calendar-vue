# KoreCalendar

Cómo se mueven, se crean y se guardan los eventos, y todo lo que admite el componente. La instalación, los eventos y los recursos están en [Primeros pasos](getting-started.md).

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
- **Teclado:** ver [Teclado](accessibility.md#teclado).

## Guardar los cambios

`action` recibe cada cambio y lo guarda donde quieras:

```ts
const guardar = ({ event, start, end, resourceIds }: KoreCalendarChange) =>
    api.patch(`/citas/${event.id}`, { start, end, resourceIds });
```

El evento se ve ya en su destino, atenuado. Si la promesa falla, vuelve a donde estaba y un aviso dice el mensaje del error. Varios seguidos se guardan de uno en uno. Si `action` escribe en la lista lo que dijo el servidor, eso es lo que queda. Con un `AbortError`, el evento vuelve sin decir que ha fallado: es para cuando no se sabe si llegó.

El cambio lleva `type` (`move`, `resize`, `create`, `edit`, `delete` o `undo`), `event` (como estaba), `start`, `end`, `allDay`, `resourceIds`, `title`, `color` y `request`, que es lo que lee Rust.

## Guardar en Rust

Con `action` en `useCalendarVisit()`, el gesto va por POST a esa ruta, con la vista y la fecha en la dirección. Las reglas llegan en la página: `Calendar::new(reloj).rules(Rules { editable: true, ..Rules::default() })`.

```rust
use kore_calendar_core::{Outcome, Rejection, Request as Gesto};

pub async fn store(Query(consulta): Query<Consulta>, request: Request) -> laravel::Result<Redirect> {
    let Ok(gesto) = serde_json::from_value::<Gesto>(request.json()?) else {
        invalid!(evento => Rejection::Invalid.to_json());
    };
    let calendario = calendario()?;
    // Los días que se ven y los de destino.
    let dias = match gesto.range(consulta.rango(&calendario).data()) {
        Ok(dias) => dias,
        Err(rechazo) => invalid!(evento => rechazo.to_json()),
    };
    let reunidos = calendario.collect(eventos_de(dias).await?, dias)?;

    match calendario.apply(&reunidos.instances, &gesto) {
        Ok(Outcome::Save(cambio)) => guardar(&calendario, &cambio).await?,
        Ok(_) => {}
        Err(rechazo) => invalid!(evento => rechazo.to_json()),
    }
    Ok(Redirect::back())
}
```

`calendario()` y `Consulta` son los de [Con Rust e Inertia](getting-started.md#con-rust-e-inertia).

El navegador adelanta la respuesta con las mismas reglas, pero **decide Rust**. Un rechazo con `to_json()` se traduce al idioma del calendario; cualquier otro mensaje de validación se enseña tal cual. Si se corta la conexión, se vuelven a pedir los eventos y se avisa de que puede haberse guardado.

`steps()` convierte un cambio en las filas que hay que insertar, cambiar o eliminar. `insertar`, `actualizar` y `eliminar` son los de tu modelo:

```rust
async fn guardar(calendario: &Calendar, cambio: &Change) -> laravel::Result<()> {
    // La serie y todas sus fechas cambiadas, también las que no se ven. En un evento suelto, ninguna.
    let familia = familia_de(cambio.series_id()).await?;
    let pasos = match calendario.steps(cambio, &familia) {
        Ok(pasos) => pasos,
        Err(rechazo) => invalid!(evento => rechazo.to_json()),
    };

    db::transaction(async |_| {
        for paso in &pasos {
            match paso {
                Step::Insert { event, adopt } => {
                    let id = insertar(event).await?;
                    // Fechas cambiadas que pasan a ser de la serie nueva.
                    for fecha in adopt {
                        let mut fecha = fecha.clone();
                        if let Some((serie, _)) = &mut fecha.overrides {
                            *serie = id.to_string();
                        }
                        actualizar(&fecha).await?;
                    }
                }
                Step::Update(evento) => actualizar(evento).await?,
                Step::Delete(id) => eliminar(id).await?,
            }
        }
        Ok(())
    })
    .await
}
```

**Pasa a `collect` solo los eventos que ese usuario puede ver**: lo que no está en `instances` no se puede tocar.

### Buscar un hueco

`free_slots()` da los huecos libres dentro del horario. El primero es «lo antes posible»:

```rust
let reunidos = calendario.collect(eventos, rango.data())?;

// Huecos de una hora en la Sala Norte, a en punto o a y media.
let huecos = free_slots(&reunidos.instances, calendario.hours_of("norte"), rango.data(), 3600, Some("norte"), Some(1800));
```

## Cambiar una serie

Al cambiar una fecha se pregunta si el cambio es para esa, para las siguientes o para todas. Con «todas», solo pasa a la serie lo que se ha cambiado: una fecha con su propio título no se lo pone a las demás. Sin `action`, el calendario aplica lo mismo a las fechas de la serie que tiene en la lista.

Si la regla no se puede correr («el primer y el tercer lunes» al martes), Rust lo rechaza y el aviso lo dice.

## Deshacer

`undoable` ofrece «Deshacer» en el aviso del último cambio. En las series no: el aviso dice qué se ha movido. Se quita al hacer otro cambio y al desmontar el calendario.

En Rust, guarda `cambio.undo()` en la sesión y aplícalo cuando llegue `Gesto::Undo`. `restore()` rechaza el de otro evento:

```rust
if let Some(deshacer) = cambio.undo() {
    session.put("agenda.deshacer", deshacer);
}
```

```rust
if let Gesto::Undo { id } = &gesto {
    let Some(ultimo) = session.get::<Undo>("agenda.deshacer") else {
        invalid!(evento => Rejection::NotFound.to_json());
    };
    let reunidos = calendario.collect(eventos, ultimo.range())?;
    match calendario.restore(&reunidos.instances, &ultimo, id) {
        Ok(Outcome::Save(cambio)) => guardar(&calendario, &cambio).await?,
        Ok(_) => {}
        Err(rechazo) => invalid!(evento => rechazo.to_json()),
    }
}
```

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
if let Gesto::Create { draft } | Gesto::Edit { draft, .. } = &gesto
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

## Pintar el evento a tu manera

El slot `event` pinta lo de dentro, en todas las vistas. `look` dice dónde está: `bar`, `dot`, `timed` o `list`.

```vue
<KoreCalendar :events="eventos">
    <template #event="{ event, time }">
        <strong>{{ event.title }}</strong> {{ time }}
    </template>
</KoreCalendar>
```

## Props

Además de estas, admite todos los [ajustes](configuration.md#ajustes) de la configuración.

| Prop | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `v-model:events` | `KoreCalendarEvent[]` | `[]` | [Los eventos](getting-started.md#eventos). Sin `v-model`, `:events` |
| `resources` | `KoreCalendarResource[]` | `[]` | [Los recursos](getting-started.md#recursos) |
| `v-model:view` | `KoreCalendarView` | `month` | [La vista](getting-started.md#vistas). Si `month` no está en `views`, la primera |
| `v-model:date` | `string` | hoy | Una fecha de lo que se ve: `2026-10-12` |
| `businessHours` | `boolean \| KoreBusinessHoursBlock \| KoreBusinessHoursBlock[]` | `false` | [El horario](getting-started.md#horario-laboral-y-disponibilidad). `false`, siempre abierto |
| `rules` | `KoreCalendarRules` | `{}` | [Qué se puede cambiar](#mover-estirar-y-elegir-un-hueco) |
| `form` | `boolean \| { repeat?: boolean }` | `false` | [El formulario](#crear-y-editar-eventos) |
| `action` | `(cambio) => unknown` | — | [Guarda un cambio](#guardar-los-cambios) |
| `undoable` | `boolean` | `false` | Ofrece [deshacer](#deshacer) |
| `timezone` | `string` | la del navegador | Solo para saber qué hora es: las horas de los eventos ya vienen en ella. La manda Rust |
| `now` | `string` | — | La hora al pintar la página, `2026-10-12 09:00`. La manda Rust |
| `loading` | `boolean` | `false` | Se están pidiendo eventos |
| `truncated` | `boolean` | `false` | Faltan fechas de alguna serie: se dice sobre la rejilla. Lo manda Rust |
| `toolbar` | `boolean` | `true` | La barra con el título y las vistas |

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
