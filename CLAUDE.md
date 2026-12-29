# kore-calendar-vue — instrucciones de sesión

> Lo general está en `../CLAUDE.md` y las reglas de componentes, en `../kore-ui-vue/CLAUDE.md`: valen también aquí. La spec es `../docs/kore-calendar-vue.md`. El original es `../kore-calendar/` (PHP + Blade + Alpine), **solo lectura**.

Node 24: `. ~/.nvm/nvm.sh && nvm use 24`.

```bash
npm test
npm run types:check
npm run build
```

- **Las horas son números:** segundos de hora de pared (`Marker`). El navegador no convierte zonas; nada de `new Date(texto)`.
- **`src/time`, `src/data` y `src/layout` no saben de Vue.** Funciones puras, iguales en Node y en el navegador.
- **La colocación se contrasta con el motor PHP.** Tras tocar `src/layout`, además de `npm test`:

  ```bash
  php scripts/casos.php layout 42 1500 > /tmp/layout.json && CASOS_LAYOUT=/tmp/layout.json npx vitest run -t "coloca igual"
  ```

- **`tests/fixtures/views.json` es el mismo archivo que `../kore-calendar-core-rust/fixtures/views.json`.** Si cambia uno, cambian los dos.
- Un dato malo (una fecha que no se entiende, un recurso repetido) se salta con un aviso; una opción mal escrita lanza un error.
