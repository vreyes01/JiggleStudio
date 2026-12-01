# Contribuir a Jiggle Studio

## Entorno
- Node.js ≥ 18. Sin dependencias en tiempo de ejecución; solo `playwright` como dependencia de desarrollo (pruebas e2e).

```bash
npm install
npx playwright install chromium   # solo para las pruebas e2e
npm run dev                         # http://localhost:5173, se reconstruye al guardar
```

## Flujo
1. Edita los módulos en `src/js/`, los estilos en `src/styles/` o el marcado en `src/index.html`.
2. `npm run check` valida la sintaxis; `npm test` ejecuta las pruebas del motor; `npm run test:e2e` las de navegador.
3. `npm run test:all` ejecuta todo (es lo que corre el CI).
4. Describe el cambio en `CHANGELOG.md` (sección *Sin publicar*).

## Convenciones
- Los módulos de `src/js/` comparten un único ámbito global (se concatenan en orden alfabético, `10-…` a `80-…`). Un archivo solo puede usar lo definido en archivos con número menor o en funciones que se invoquen más tarde.
- Interfaz y comentarios en español. Sin dependencias externas ni peticiones de red en tiempo de ejecución (el GIF se codifica con `src/js/72-gif.js`).
- La física es determinista: no uses `Math.random()` en el paso de simulación; el bucle perfecto depende de ello.
- Cada cambio en física, zonas o exportación debe tener una prueba en `tests/unit` o `tests/e2e`.
