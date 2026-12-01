# Desarrollo

Requisitos: Node.js ≥ 18.

```bash
git clone https://github.com/vreyes01/JiggleStudio.git
cd JiggleStudio
npm install                          # solo instala Playwright (pruebas e2e)
npm run build                        # genera dist/index.html (un único archivo autocontenido)
npm run dev                          # http://localhost:5173, se reconstruye al guardar
```

| Comando | Qué hace |
|---|---|
| `npm run build` | genera `dist/index.html` |
| `npm run dev` | servidor local con reconstrucción automática |
| `npm run check` | valida la sintaxis del conjunto |
| `npm test` | pruebas unitarias del motor de física |
| `npm run test:e2e` | pruebas en navegador (`npx playwright install chromium` la primera vez; `CHROME_PATH` para usar otro Chrome) |
| `npm run test:all` | todo lo anterior (lo que ejecuta el CI) |

## Estructura

```
src/
  index.html        plantilla (marcado de la interfaz)
  styles/main.css   estilos
  js/               módulos (se concatenan en orden: 10-core … 80-boot)
scripts/            build, servidor de desarrollo, runner de pruebas, generador del ejemplo
tests/unit/         pruebas del motor de física (sin navegador)
tests/e2e/          pruebas de la app en Chromium (Playwright)
docs/               arquitectura, guía de ajustes y esta página
examples/           proyecto de ejemplo
```

Más detalle: [ARQUITECTURA.md](ARQUITECTURA.md) · [CONTRIBUTING.md](../CONTRIBUTING.md).

## Publicación

- **GitHub Pages**: el flujo `pages.yml` publica `dist/index.html` en cada push a `main` (activar *Settings → Pages → Source: GitHub Actions*).
- **Release**: al subir una etiqueta `vX.Y.Z` que coincida con `package.json`, el flujo `release.yml` adjunta el HTML autocontenido.
