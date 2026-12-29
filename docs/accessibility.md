# Accesibilidad

Qué oye quien usa un lector de pantalla, qué se puede hacer con el teclado y cuánto mide lo que se pulsa.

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

En escritura de derecha a izquierda, las flechas se invierten.

En el formulario se escriben la fecha, la hora y el recurso sin pasar por la rejilla: ver [Crear y editar eventos](kore-calendar.md#crear-y-editar-eventos).

## Lectores de pantalla

- **La rejilla** es una tabla con el título del periodo como nombre. Cada evento está en la celda del día en que empieza. Cada día dice su fecha completa, y hoy lleva `aria-current="date"`.
- **La agenda** es una lista con un título por día.
- **En el cronograma**, cada recurso es la cabecera de su fila, y los grupos se pliegan con un botón que dice si están abiertos.
- **Un evento** con `url` es un enlace; si se puede pulsar o mover, un botón. Los demás son texto.
- **Los conflictos** se dicen con texto («En conflicto con «Reunión»»), además del icono y el borde.
- **Lo que está fuera del horario**, la línea de la hora actual y los puntos de color son decoración y no se leen.

## Anuncios

- El título del periodo se anuncia al cambiarlo.
- Al agarrar, mover y soltar un evento con el teclado se anuncia dónde queda, y si no se puede, por qué.
- El resultado de guardar sale también en un aviso, que necesita `<KoreToaster />` en el layout.

## Foco

«+N más» abre una ventana con todos los eventos del día. Al cerrarla, el foco vuelve al botón. Al cerrar el formulario, vuelve a donde estaba. El marco del foco usa `--kore-ring`.

## Objetivos táctiles

Lo que se pulsa mide 24 px como poco, y 44 con el dedo. Se cambia con `--kore-calendar-target-min` y `--kore-calendar-target-coarse`.

- Con el dedo, para mover un evento o elegir un hueco hay que mantener pulsado 450 ms. Deslizar desplaza la página.
- Los bordes para estirar ocupan como mucho un tercio del evento, y el 40 % con el dedo: el resto sirve para moverlo. Con el dedo no hay borde de inicio.
- Un evento muy corto en una vista por horas puede medir menos de 24 px: su alto depende de lo que dura. `eventMinMinutes` y `--kore-calendar-slot-height` lo suben.

## Movimiento

El fondo de un evento cambia con una transición al pasar el ratón, y la flecha de un grupo gira al plegarlo. Si el sistema pide menos movimiento, ninguna de las dos se anima.
