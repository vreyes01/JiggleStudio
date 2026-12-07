# Arquitectura

Aplicación de una sola página sin dependencias de ejecución. `scripts/build.mjs` concatena los módulos de `src/js/` (en orden alfabético) dentro de `src/index.html`, junto con `src/styles/main.css`, y produce `dist/index.html`. Los módulos comparten un ámbito global, de modo que el orden de los prefijos numéricos importa.

| Módulo | Contenido |
|---|---|
| `10-core.js` | constantes (`SIM=1000`, `DT=1/120`, `MASTER_FPS=60`), estado `S`, presets físicos, `snapDur`, `zonePeriod` |
| `20-geometry.js` | `newZone`, `applyPreset`, SDF de cada figura (`makeSDF`), lazo (`tracePath`, `simplifyPath`) |
| `30-physics.js` | clase `World`: malla, restricciones, integración, excitadores, sincronía, agarre/empuje |
| `40-render.js` | `GLRenderer` (WebGL2 → WebGL1) y `C2DRenderer` (triángulos afines en Canvas 2D) |
| `50-app.js` | imagen, layout/zoom/pan, horneado del bucle (`bakeLoop`, `Loop`), bucle principal `frame()` |
| `55-auto.js` | modo Auto: máscara del sujeto, regiones por k-means en Lab, ojos, creación de zonas |
| `60-ui.js` | historial (deshacer), zonas, punteros, superposición, paneles |
| `70-export.js` | exportador fuera de pantalla, flujo de exportación de GIF/vídeo, ZIP propio, PNG, proyecto JSON |
| `72-gif.js` | codificador GIF propio (sin DOM): paleta global por mediana de corte, fotogramas diferenciales, LZW |
| `80-boot.js` | iconos, enlaces de interfaz, atajos, arranque |

## Física (`World`)

- **Integración**: Verlet con paso fijo de 1/120 s y acumulador; el render interpola entre pasos.
- **Restricciones** (XPBD): estructurales, de cizalla y de flexión; conservación del área por celda («volumen»).
- **Resorte a casa**: fuerza proporcional al desplazamiento respecto al reposo, con amortiguación asimétrica (al alejarse / al volver) que da el parámetro *Rebote*.
- **Propagación**: suavizado laplaciano de velocidades entre nodos vecinos.
- **Parámetros por nodo**: se mezclan desde las zonas con una máscara suave (`smoothstep` de la SDF → *Borde suave*). Las zonas **Ancla** fijan el peso de desplazamiento a 0.
- **Excitadores**: desplazan el objetivo del resorte (lineal, radial, giro, aplastar para el parpadeo) con ondas seno, pulso, ruido o latido. El período se ajusta a `T/n` para que el bucle cierre.
- **Sincronía**: cada zona libre de un grupo toma como objetivo el desplazamiento medio de las demás (ganancia < 1, así no se realimentan).

## Agarre y estiramiento 3D

`beginGrab` recoge los nodos hasta 1,9 R del punto agarrado; cada paso del solver arrastra cada nodo con peso `smoother(1 − d/R_eff)`, donde `R_eff` crece de R a 1,75 R conforme se estira. Cada nodo tiene además una **elevación** `z` (muelle amortiguado hacia un objetivo `peso · 0,62 R`) que al soltar vuelve a 0 con un pequeño rebote. En `fillDisplay` los puntos elevados se agrandan alrededor del cursor con una perspectiva simple (`f = D / (D − z)`) y por pendiente se calcula un valor de sombreado que el shader usa para luz y brillo suaves. El exportador no aplica ese sombreado.

## Bucle perfecto

`bakeLoop` calienta el mundo hasta que el residuo entre ciclos baja de ~0,2 px (o agota los ciclos), graba `N = T·60` fotogramas maestros solo de los nodos activos, reparte con `smoothstep` el pequeño residuo entre último y primer fotograma e interpola linealmente para reproducir y exportar a cualquier FPS. Los cambios de zonas reinician el horneado con un *debounce* de 450 ms reutilizando el estado caliente.

## Modo Auto

1. Máscara del sujeto: canal alfa o distancia al color mediano del borde; se limpia, se conserva el componente mayor y se rellenan huecos.
2. Ojos: manchas oscuras compactas, emparejadas por tamaño y altura.
3. Regiones (niveles Medio/Alto/Máximo): k-means determinista en Lab, fusión de centros próximos, eliminación de líneas finas, filtro de moda, componentes conexas → polígonos (Moore + RDP + Chaikin).
4. Cada región recibe un papel (rostro, pelo, ropa, detalle) y un preset con pivote en el punto más cercano al centro de la cabeza.
5. Nivel Básico: cuerpo elíptico y apéndices por apertura morfológica.

Es heurístico: funciona mejor con fondo liso o PNG recortado. Las zonas resultantes son normales y editables.

## Formato de proyecto (`.json`)

```jsonc
{ "app": "jiggle-studio", "version": 1, "appVersion": "1.0.0", "name": "…",
  "image": "data:image/…" | null,       // opcional
  "imageSize": [w, h], "simSize": [w, h],
  "zones": [ { "id", "name", "kind", "type": "free|anchor", "stiffness", "damping", … } ],
  "nextId": 12, "settings": { "meshN": 60, "loopDur": 4, "fps": 30, … } }
```

Al cargar, `sanitizeZone` valida y limita cada campo; las coordenadas se reescalan si `simSize` difiere.

## Exportación de GIF

`exportGIF` renderiza ~8 fotogramas repartidos por el bucle para construir **una paleta global** (mediana de corte sobre un histograma 5-5-5), y después codifica todos los fotogramas con `GifEncoder`:
- **Opacos**: fotogramas diferenciales; solo se escribe el rectángulo que cambia y el resto va con el índice transparente («sin cambio», descarte 1). Un fotograma idéntico al anterior se fusiona sumando el retardo.
- **Con transparencia**: cada fotograma recortado a su caja visible, descarte 2.
- **Calidad** (`S.set.gifQuality`): *alta* = 255 colores sin pérdida; *equilibrada* = 128 colores + tolerancia 150; *pequeña* = 96 colores + tolerancia 400. La tolerancia deja sin tocar los píxeles cuyo color cambia de forma imperceptible respecto a lo ya mostrado (sin acumular deriva).
- LZW con tabla por marcas (sin reasignar memoria por fotograma). Sin red, sin workers y sin librerías.

## Pruebas

- `tests/unit/physics.test.mjs`: carga `10`, `20` y `30` en un `vm` aislado y comprueba estabilidad, retorno al reposo, periodicidad del bucle, sincronía y parpadeo.
- `tests/unit/gif.test.mjs`: codifica GIFs y los decodifica con un decodificador independiente (LZW, descartes, transparencia) para comparar píxeles.
- `tests/e2e/app.test.mjs`: abre `dist/index.html` en Chromium y prueba arranque, carga de imagen, zoom, dibujo con zoom, modo Auto con bucle válido, proyectos, deshacer y exportación de GIF (opaco y transparente, sin red).
