# Jiggle Studio

Anima cualquier imagen con **física de gelatina**: dibuja zonas sobre una ilustración, dales rigidez, rebote o un movimiento automático, y exporta un GIF, un vídeo o una secuencia PNG con transparencia. Todo ocurre **en tu navegador**: sin backend, sin subir archivos.

- Física Verlet/XPBD a 120 Hz fijos (malla ~60×60) con restricciones estructurales, de cizalla, de flexión y de volumen.
- Render WebGL (con alternativa 2D), ratón y táctil (agarrar, estirar, empujar, pellizcar para zoom).
- **Modo Auto**: detecta el sujeto, sus regiones de color y los ojos, y crea las zonas por ti.
- **Modo Bucle**: movimiento periódico que cierra perfecto, listo para GIF/WebM/MP4/PNG.

## Uso rápido

```bash
git clone https://github.com/vreyes01/JiggleStudio.git
cd JiggleStudio
npm run build          # genera dist/index.html (un solo archivo autocontenido)
```

Abre `dist/index.html` con doble clic o sírvelo desde cualquier servidor estático. No necesita instalar nada para construir (solo Node ≥ 18).

Para desarrollar: `npm run dev` → http://localhost:5173 (reconstruye al guardar).
En la carpeta `examples/` hay un proyecto de ejemplo: **Cargar** → `personaje-demo.json`.

## Flujo de trabajo

1. **Imagen** (o arrástrala): PNG, JPG o WEBP; los PNG con transparencia se respetan al exportar.
2. Pulsa **Auto** para que la app proponga las zonas, o dibújalas tú (`C` círculo, `R` rectángulo, `E` elipse, `P` polígono, `L` lazo).
3. Ajusta cada zona: *Rigidez, Amortiguación, Masa, Rebote, Borde suave*, tipo **Libre** o **Ancla**, preset (Gelatina, Resorte, Péndulo, Respiración, Viento, Latido, Parpadeo, Mirada) y su **excitador** (seno, pulso, ruido, latido; lineal, radial, giro o aplastar).
4. Enlaza zonas en un grupo (**Sincronizar movimiento**) para que se muevan en la misma dirección.
5. En **Bucle**, fija duración y FPS; la app calienta la simulación hasta un movimiento periódico y cierra el bucle.
6. **Exportar**: GIF, WebM/MP4, PNG-ZIP, captura PNG. **Guardar** crea un proyecto JSON (con la imagen incrustada si quieres).

| Atajo | Acción |
|---|---|
| `I` / `V` | interactuar / seleccionar |
| `C` `R` `E` `P` `L` | círculo, rectángulo, elipse, polígono, lazo |
| `Espacio` | reproducir / pausa |
| Rueda · `+` `−` `0` | zoom · `0` ajusta a la ventana |
| `Espacio`+arrastrar · botón central · dos dedos | mover la vista |
| `Ctrl+Z` / `Ctrl+Shift+Z` | deshacer / rehacer |
| `Ctrl+S` | guardar proyecto |

Guía de parámetros para pelo, gelatina, tela y globo: [docs/GUIA-DE-AJUSTES.md](docs/GUIA-DE-AJUSTES.md).

## Estructura

```
src/
  index.html        plantilla (marcado de la interfaz)
  styles/main.css   estilos
  js/               módulos (se concatenan en orden: 10-core … 80-boot)
scripts/            build, servidor de desarrollo, runner de pruebas, generador del ejemplo
tests/unit/         pruebas del motor de física (sin navegador)
tests/e2e/          pruebas de la app en Chromium (Playwright)
docs/               arquitectura y guía de ajustes
examples/           proyecto de ejemplo
```

Detalles del diseño: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run build` | genera `dist/index.html` |
| `npm run dev` | servidor local con reconstrucción automática |
| `npm run check` | valida la sintaxis del conjunto |
| `npm test` | pruebas unitarias del motor |
| `npm run test:e2e` | pruebas en navegador (`npx playwright install chromium` la primera vez; `CHROME_PATH` para usar otro Chrome) |
| `npm run test:all` | todo lo anterior (lo que ejecuta el CI) |

## Compatibilidad

Navegadores modernos con WebGL (Chrome, Edge, Firefox, Safari). Exportar GIF carga `gif.js` desde un CDN la primera vez; WebM/MP4 usa `MediaRecorder` (el formato disponible depende del navegador).

## Licencia

[MIT](LICENSE) © 2026 vreyes01
