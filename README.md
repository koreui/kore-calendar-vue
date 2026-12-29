# @kore-ui/calendar-vue

Calendario y recursos para Vue 3 e Inertia, con el aspecto de [`@kore-ui/vue`](https://github.com/koreui/kore-ui-vue): mes, semana, día, agenda, por recurso y cronograma. Las reglas del servidor (zonas, repeticiones, validar cambios) están en el crate [`kore-calendar-core`](https://github.com/koreui/kore-calendar-core-rust).

Se ven las nueve vistas y los eventos se mueven, se estiran y se eligen huecos con ratón, dedo o teclado; pulsar un evento o un hueco abre su formulario, también con series. El uso está en [`docs/calendar.md`](docs/calendar.md); los cambios, en [`CHANGELOG.md`](CHANGELOG.md).

```bash
# Aún no está en npm: se instala con el paquete compilado de cada versión.
npm install \
    https://github.com/koreui/kore-ui-vue/releases/download/v0.1.0/kore-ui-vue-0.1.0.tgz \
    https://github.com/koreui/kore-calendar-vue/releases/download/v0.1.0/kore-ui-calendar-vue-0.1.0.tgz
```

```vue
<KoreCalendar :events="[{ id: 1, title: 'Daily', start: '2026-10-12 09:00' }]" />
```
