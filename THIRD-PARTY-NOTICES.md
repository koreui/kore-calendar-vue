# Avisos de terceros

## FullCalendar

- Proyecto: [FullCalendar](https://fullcalendar.io), v7.1.3 (paquete `@full-ui/preact`).
- Licencia: MIT.
- Qué se tomó: el algoritmo de colocación de eventos. Nada de los paquetes Premium.

| Archivo de FullCalendar | Aquí |
|---|---|
| `packages/preact/src/seg-placement/kernel.ts` | `src/layout/placement.ts` |
| `packages/preact/src/seg-placement/span-math.ts` | `src/layout/spans.ts` |
| `packages/preact/src/daygrid/seg-placement-adapter.ts` | `src/layout/day-row.ts` |
| `packages/preact/src/timegrid/seg-placement-adapter.ts` | `src/layout/time-column.ts` |

### Licencia

```
MIT License

Copyright (c) 2026 Adam Shaw

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
