# Configuración

Los ajustes del calendario: qué vistas hay, cómo se reparten las horas, los formatos de fecha y los textos.

## Cómo se resuelve un valor

Cada ajuste se puede dar en tres sitios. Gana el último que lo diga:

1. Los valores de fábrica. `locale` y `firstDay` salen de `createKoreUi()`: son `form.datepicker.locale` y `form.datepicker.startOfWeek`.
2. `createKoreCalendar()`, para toda la aplicación. Es opcional.
3. La prop del mismo nombre en `<KoreCalendar>`.

```ts
import { createKoreCalendar } from '@kore-ui/calendar-vue';

app.use(createKoreCalendar({ hiddenDays: [0], slotMinTime: '08:00', slotMaxTime: '20:00' }));
```

```vue
<KoreCalendar :events="eventos" :hidden-days="[0, 6]" slot-min-time="07:00" />
```

`undefined` cuenta como no dicho. Los `formats` de una etiqueta sustituyen a los de `createKoreCalendar()`, no se combinan con ellos.

## Ajustes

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

Con `maxEvents` o `maxEventRows` en `null`, caben todos.

## Formatos

Cada clave de `formats` son opciones de `Intl.DateTimeFormat`. Las que no digas se quedan con las de fábrica:

| Clave | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `monthTitle` | `object` | `{ month: 'long', year: 'numeric' }` | El título del mes |
| `weekTitle` | `object` | `{ day: 'numeric', month: 'short', year: 'numeric' }` | El título de una semana |
| `dayTitle` | `object` | `{ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }` | El título de un día |
| `dayHeader` | `object` | `{ weekday: 'short', day: 'numeric' }` | La cabecera de una columna. Sin decirlo se escribe con `weekday` y `dayNumber` |
| `dayLong` | `object` | `{ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }` | El día entero: lo que oye quien usa un lector de pantalla |
| `weekday` | `object` | `{ weekday: 'short' }` | El nombre del día |
| `dayNumber` | `object` | `{ day: 'numeric' }` | El número del día |
| `time` | `object` | `{ hour: 'numeric', minute: '2-digit' }` | Una hora |

```vue
<KoreCalendar :events="eventos" :formats="{ time: { hour: '2-digit', minute: '2-digit', hour12: false } }" />
```

## Pantallas estrechas

`mobile-view` es la vista con la que se abre en una pantalla estrecha; `list` o `day` son las que mejor caben. El usuario puede cambiarla. La barra pasa a una lista desplegable de vistas, y las columnas que no caben se desplazan de lado.

```vue
<KoreCalendar :events="eventos" mobile-view="list" />
```

Con `useCalendarVisit()`, ponlo en su opción `mobileView`.

## Idioma y textos

Los textos están en español e inglés: en español si `locale` empieza por `es`, y si no, en inglés. Las fechas salen en cualquier idioma: las escribe `Intl`, y en algunos idiomas los nombres cambian de un navegador a otro («Sept», «Sep»). Vue lo corrige al cargar.

`messages` cambia los textos que quieras, o los traduce. Los trozos con `:` se sustituyen:

```ts
app.use(createKoreCalendar({ messages: { today: 'Ahora', more: '+:count' } }));
```

Las claves son las del tipo `KoreCalendarMessages`. Estas son las que más se cambian:

| Clave | En español | Dónde sale |
|---|---|---|
| `today`, `previous`, `next` | Hoy, Anterior, Siguiente | La barra |
| `view_month`, `view_week`, `view_day`, `view_list` | Mes, Semana, Día, Agenda | Las vistas |
| `more` | +:count más | Lo que no cabe |
| `no_events` | No hay eventos en este periodo | La agenda vacía |
| `all_day` | Todo el día | El carril de arriba |
| `form_create`, `form_edit` | Nuevo evento, Editar evento | El formulario |
| `overlap_rejected`, `outside_business_hours` | Se solapa con «:title», Fuera del horario laboral | Un cambio rechazado |
