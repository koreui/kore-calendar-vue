# iCalendar

Exportar los eventos a un archivo `.ics` e importar el de Google Calendar, Outlook o Apple Calendar. Se hace en Rust, con el crate `kore-calendar-core`; en Vue solo hay un enlace y un formulario.

## Exportar

```rust
use kore_calendar_core::ICalWriter;
use laravel::http::Download;

pub async fn show() -> laravel::Result<Download> {
    let ics = ICalWriter::new("miapp.com").name("Agenda del equipo").write(&eventos().await?)?;

    Ok(Download::new("agenda.ics", ics))
}
```

```vue
<KoreButton label="Exportar" href="/agenda.ics" as="a" />
```

`as="a"` evita que Inertia intente navegar al archivo.

- **Pasa las series como están guardadas**, sin expandir: van con su regla, sus fechas excluidas y las cambiadas.
- **El dominio no debe cambiar.** Con el `id` del evento forma el `UID`, `1@miapp.com`. Si cambia, Google y Outlook duplican los eventos al volver a importarlos.
- `eventos()` tiene que dar solo los que ese usuario puede ver.

| Opción | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `new(dominio)` | `&str` | — | Obligatorio. Lo que va detrás de la `@` del `UID` |
| `name()` | `&str` | — | El nombre del calendario |
| `default_duration()` | `u32` | — | Segundos que dura un evento con hora y sin fin. Sin decirlo sale sin fin, y algunos programas lo pintan como un punto |
| `stamp()` | `Timestamp` | ahora | La fecha del archivo. Para que las pruebas den siempre lo mismo |

## Importar

```rust
use kore_calendar_core::ICalReader;
use laravel::http::UploadedFile;
use laravel::prelude::*;
use laravel::validation::invalid;

#[laravel::input]
#[validate(authenticated)]
pub struct Importacion {
    #[validate(required, extensions("ics"), max_kilobytes(5120))]
    archivo: Option<UploadedFile>,
}

pub async fn store(Valid(datos): Valid<Importacion>) -> laravel::Result<Redirect> {
    let Some(archivo) = datos.archivo else {
        return Ok(Redirect::back());
    };
    let leido = match ICalReader::new().id_prefix("importado:").read(archivo.bytes().await?) {
        Ok(leido) => leido,
        Err(motivo) => invalid!(archivo => motivo.message),
    };

    for aviso in &leido.errors {
        tracing::warn!("{aviso}"); // Con el número de línea.
    }
    for evento in leido.events {
        guardar(evento).await?;
    }
    Ok(Redirect::back())
}
```

En Vue, un formulario con `KoreUpload`. Si el archivo no vale, el motivo sale bajo el campo:

```vue
<script setup lang="ts">
import { useForm } from '@inertiajs/vue3';
import { KoreButton, KoreUpload, provideKoreErrors } from '@kore-ui/vue';

const form = useForm<{ archivo: File | null }>({ archivo: null });
provideKoreErrors(() => form.errors);
</script>

<template>
    <form @submit.prevent="form.post('/agenda/importar')">
        <KoreUpload v-model="form.archivo" name="archivo" label="Archivo .ics" accept=".ics" />
        <KoreButton type="submit" label="Importar" :loading="form.processing" />
    </form>
</template>
```

`read()` no guarda nada. Devuelve un `ICalFile` con `name`, `events`, `errors` y `warnings`.

| Opción | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `id_prefix()` | `&str` | — | Lo que se antepone a cada `id`. Hace falta si mezclas lo leído con eventos tuyos: el `UID:1` del archivo y tu evento 1 serían el mismo |
| `uid_domain()` | `&str` | — | El dominio de `ICalWriter::new()`, para recuperar tus `id` al leer un archivo que exportaste tú |
| `untitled()` | `&str` | `(sin título)` | El título de un evento que no tiene |
| `zone()` | `TimeZone` | — | Entre varias zonas con los mismos cambios de hora, cuál prefieres |
| `language()` | `Language` | `Es` | El idioma de los errores y los avisos |
| `strict()` | — | — | Falla la lectura entera con el primer evento que no se entiende |
| `max_bytes()` | `usize` | 5 MB | Un archivo mayor se rechaza sin leerlo |
| `max_events()` | `usize` | `10000` | Desde ahí se deja de leer, y queda un error |
| `max_notices()` | `usize` | `100` | Cuántos errores y avisos se guardan. `error_count` y `warning_count` los cuentan todos |

### Errores y avisos

- **`read()` falla** si no es un archivo iCalendar o si es demasiado grande.
- **Un evento que no se entiende se salta** y queda en `errors`, con su línea: una fecha que no existe, una zona desconocida, una regla que no vale.
- **`warnings`** es lo que se leyó con una salvedad: una zona de Outlook convertida, una dirección peligrosa quitada, un evento sin `UID`, al que se le pone uno que depende de su contenido.

Cada uno lleva `line` y `message`, y se puede mandar a la página tal cual.

### Qué se lee

| En el archivo | En `CalendarEvent` |
|---|---|
| `UID` | `id` |
| `SUMMARY` | `title` |
| `DTSTART`, `DTEND`, `DURATION` | `start`, `end` |
| `RRULE`, `EXDATE` | `rule`, `exdates` |
| `RECURRENCE-ID` | `overrides`: la serie y la fecha que sustituye |
| `URL` | `url`. Solo relativas, `http`, `https`, `mailto` y `tel` |
| `X-KORE-COLOR` o `COLOR` | `color` |
| `X-KORE-RESOURCES` | `resource_ids` |
| `X-KORE-DISPLAY` | `display` |
| `DESCRIPTION`, `LOCATION`, `STATUS`, `CATEGORIES`, `ORGANIZER`, `ATTENDEE`, `SEQUENCE` | `meta`: `description`, `location`, `status`, `categories`, `organizer`, `attendees`, `sequence` |
| Las demás `X-…` | `meta.x` |

`meta` llega al navegador: quita lo que no deba verse, como los asistentes.

No se leen las tareas ni las alarmas. `RDATE` y `EXRULE` tampoco, y dejan un aviso: a la serie pueden faltarle o sobrarle fechas.

## Sumar un archivo a la agenda

Para enseñar los festivos de un `.ics` junto a tus eventos, únelos antes de `collect`:

```rust
let festivos = ICalReader::new().id_prefix("festivos:").read(&bytes)?;

eventos.extend(festivos.events);
let reunidos = calendario.collect(eventos, rango.data())?;
```

El archivo se analiza en cada petición. Si es grande, guarda los eventos ya leídos.

## Cómo viaja cada fecha

| En Rust | En el archivo |
|---|---|
| Un día sin hora: `2026-10-16` | `DTSTART;VALUE=DATE:20261016` |
| Hora de pared: `2026-10-16 09:00` | `DTSTART:20261016T090000`, sin zona |
| Con zona: `Europe/Madrid` | `DTSTART;TZID=Europe/Madrid:20261016T090000`, con la definición de la zona |
| En UTC | `DTSTART:20261016T070000Z` |

- **Con un desplazamiento fijo** (`+02:00`), un evento suelto sale en UTC, y una serie, con una zona `UTC+0200`.
- **`UNTIL`** se reescribe en la forma que pide el formato. Las fechas de la serie son las mismas.
- **La hora que se repite en otoño** se lee siempre como la primera. Un evento que está en la segunda sale en UTC.
- **Las zonas de Outlook** («Romance Standard Time») se convierten a una zona IANA comparando los cambios de hora que trae el archivo. Hay un aviso por cada una. La zona elegida tiene los mismos cambios, pero puede no ser la ciudad del usuario: Madrid y París cambian a la vez.

## Ida y vuelta

Leer lo que se ha exportado da los mismos eventos, con estas diferencias:

- El `id` vuelve con su dominio, salvo que pongas `uid_domain()`.
- Una fecha cambiada vuelve con el `id` `{serie}#{fecha}`.
- No viajan `overlap`, `group_id`, los permisos, `organizer` ni `attendees`.
- De `meta` solo viajan `description`, `location`, `status`, `categories`, `sequence` y `x`.
