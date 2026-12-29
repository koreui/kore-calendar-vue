# Tema

Cómo cambiar los colores y los tamaños del calendario. Los colores salen de los tokens de `@kore-ui/vue`, también en modo oscuro.

## Personalizar

Importa la hoja del calendario después de la de `@kore-ui/vue`, y cambia los tokens debajo, sin `@layer`:

```css
@import 'tailwindcss';
@import '@kore-ui/vue/theme.css';
@import '@kore-ui/calendar-vue/theme.css';

:root {
    --kore-calendar-slot-height: 3rem;
    --kore-calendar-today: color-mix(in oklch, var(--kore-primary) 14%, transparent);
}

.dark {
    --kore-calendar-non-business: color-mix(in oklch, var(--kore-muted) 60%, transparent);
}
```

Para un solo calendario, defínelos en su clase:

```css
.agenda-compacta {
    --kore-calendar-slot-height: 1.75rem;
    --kore-calendar-column-min: 3.5rem;
}
```

```vue
<KoreCalendar class="agenda-compacta" :events="eventos" />
```

## Tokens del calendario

| Token | Tipo | De fábrica | Descripción |
|---|---|---|---|
| `--kore-calendar-max-height` | medida | `44rem` | Alto máximo de las vistas por horas y de los cronogramas. `none` quita el desplazamiento propio |
| `--kore-calendar-slot-height` | medida | `2.5rem` | Alto de una ranura |
| `--kore-calendar-event-height` | medida | `1.5rem` | Alto de un evento en el mes y en el cronograma |
| `--kore-calendar-column-min` | medida | `4.5rem` | Ancho mínimo de una columna por horas |
| `--kore-calendar-resource-width` | medida | `12rem` | Ancho de la columna de recursos del cronograma |
| `--kore-calendar-resource-width-narrow` | medida | `7rem` | Lo mismo en estrecho |
| `--kore-calendar-timeline-slot-min` | medida | `6rem` | Ancho mínimo de una ranura del cronograma |
| `--kore-calendar-timeline-row-min` | medida | `2.5rem` | Alto mínimo de una fila del cronograma |
| `--kore-calendar-timeline-group-height` | medida | `2.5rem` | Alto de la fila de un grupo. Con el dedo, `3.25rem` |
| `--kore-calendar-target-min` | medida | `1.5rem` | Lo que mide como poco lo que se pulsa |
| `--kore-calendar-target-coarse` | medida | `2.75rem` | Lo mismo con el dedo |
| `--kore-calendar-today` | color | `color-mix(in oklch, var(--kore-primary) 8%, transparent)` | Fondo de hoy |
| `--kore-calendar-now` | color | `var(--kore-destructive)` | La línea de la hora actual |
| `--kore-calendar-non-business` | color | `color-mix(in oklch, var(--kore-muted-fg) 9%, transparent)` | Lo que queda fuera del horario. En oscuro, `--kore-muted` al 85 % |
| `--kore-calendar-other-month` | color | `var(--kore-muted-fg)` | El número de los días de otro mes |

## Color de los eventos

`color` es un token (`primary`, `secondary`, `accent`, `success`, `warning`, `destructive`, `info`, `muted` o de `chart-1` a `chart-8`) o un color CSS. Sin él, el evento lleva el de su recurso y, si no tiene, el primario.

Un token cambia con el tema; un color CSS, no. Lo que no se reconoce se descarta.

- **Fondo:** el color al 16 % sobre `--kore-surface`, y al 24 % con el ratón encima, con un borde de 3 px del color entero. El borde es discontinuo si el evento viene de antes.
- **Texto:** siempre `--kore-fg`, para que se lea con cualquier color.
- **En conflicto:** un borde fino de `--kore-destructive`.

Para dar otro color a los que no tienen ninguno, define `--kore-event` en el calendario:

```css
.agenda-sala { --kore-event: var(--kore-chart-3); }
```

## Tokens que usa de kore-ui

| Parte | Tokens |
|---|---|
| Fondo | `--kore-surface` |
| Líneas y bordes | `--kore-border` |
| Cabeceras y días de otros meses | `--kore-muted-fg` |
| Hoy y la previsualización de un cambio | `--kore-primary`, `--kore-primary-fg` |
| Conflictos, la hora actual y un destino que no vale | `--kore-destructive` |
| Foco | `--kore-ring`, `--kore-ring-width` |
| Esquinas | `--kore-radius-sm` |
| La transición del fondo al pasar el ratón | `--kore-duration-fast`, `--kore-ease-out` |

## Modo oscuro

Sigue al de `@kore-ui/vue`: la clase `.dark` o `data-theme="dark"` en `<html>`. No hay que hacer nada.

Si lo pones en un contenedor y no en `<html>`, `--kore-calendar-today` y `--kore-calendar-now` se quedan con el valor claro, porque se calculan en `:root`: vuelve a definirlos en el contenedor.

## Ancho

El mes y los cronogramas se adaptan al ancho del calendario, no al de la pantalla: por debajo de `40rem` los eventos del mes se quedan en su nombre o en un punto, y la columna de recursos usa su ancho estrecho. En una columna `auto` de una rejilla CSS no hay ancho que medir: dale `1fr`.

Al imprimir, las vistas por horas y los cronogramas salen enteros, sin desplazamiento.
