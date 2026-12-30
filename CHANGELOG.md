# Changelog

## 0.1.1 (2026-12-29)

- La librería se publica en un archivo por módulo, como `@kore-ui/vue`: se carga solo lo que se usa. No cambia cómo se importa.
- Documentación nueva, en seis documentos: primeros pasos, `KoreCalendar`, configuración, tema, accesibilidad e iCalendar. Los ejemplos de Rust guardan también las series y deshacen, y se corrige el de las repeticiones.

## 0.1.0 (2026-12-29)

- Las nueve vistas, los gestos con ratón, dedo y teclado, el formulario, las series y `useCalendarVisit()`.
- Los eventos sin recurso tienen su fila o columna, y con el teclado se llevan de ella a una sala.
- «+3» en una columna por horas tiene fondo y se lee encima de los eventos; el nombre de una sala ocupa hasta dos líneas.
- Si se cae la red al guardar, avisa de que puede haberse guardado en vez de decir que falló. Si no se pueden pedir otros días, lo dice.
- Quitar la fecha de fin quita la hora, y un título demasiado largo dice cuánto cabe. Se puede acabar justo a la hora en que cambia el reloj.
- Un título que no es texto ya no tumba la página. Soltar fuera cancela y la rejilla no sigue desplazándose.
- En Firefox, cerrar «+N más» pulsando fuera ya no elige el día de debajo.
- En un cronograma de varios días, el nombre de cada evento dice también el día.
- Los eventos de la ventana «+N más» miden 24 px de alto como poco, y 44 con el dedo.
- Con el teclado, un evento sin recurso vuelve a pasar al día siguiente aunque no haya sala a la que llevarlo.
- Quitar el día completo en el formulario respeta `startEditable: false`, como ya hacía al moverlo.
- `useCalendarVisit()` respeta el `onNetworkError` que se le pase en `visit`.
- Re Pág y Av Pág desde un evento conservan el foco, y se pueden repetir. También al contestar a cuáles alcanza el cambio de un evento que se repite arrastrado con el ratón.
- Requisitos: Vue 3.5.19, Tailwind CSS 4.1 y, si se usa, Inertia 3.3.
