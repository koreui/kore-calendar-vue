# @kore-ui/calendar-vue

Calendario y recursos para Vue 3 e Inertia, con el aspecto de `@kore-ui/vue`: mes, semana, día, agenda, por recurso y cronograma. Las reglas del servidor (zonas, repeticiones, validar cambios) están en el crate `kore-calendar-core`.

Se ven las nueve vistas y los eventos se mueven, se estiran y se eligen huecos con ratón, dedo o teclado; pulsar un evento o un hueco abre su formulario, también con series. El uso está en [`docs/calendar.md`](docs/calendar.md); los cambios, en [`CHANGELOG.md`](CHANGELOG.md).

```bash
npm install @kore-ui/vue @kore-ui/calendar-vue
```

```vue
<KoreCalendar :events="[{ id: 1, title: 'Daily', start: '2026-10-12 09:00' }]" />
```
