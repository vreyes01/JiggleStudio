# Jiggle Studio

**Dale vida a tus ilustraciones.** Jiggle Studio hace que una imagen se mueva como gelatina: el pelo ondea, los ojos parpadean, el cuerpo respira, los pendientes se balancean. Subes una imagen, marcas qué partes se mueven (o dejas que la app lo haga sola) y descargas un GIF, un vídeo o una secuencia PNG con transparencia.

Funciona **directamente en tu navegador**: no hay que instalar nada, no hay cuentas y **tus imágenes nunca se suben a ningún servidor**.

## Abrir la aplicación

- **Online:** https://vreyes01.github.io/JiggleStudio/ *(disponible cuando el sitio esté publicado en GitHub Pages)*
- **En tu equipo:** descarga `jiggle-studio-vX.Y.Z.html` desde [Releases](https://github.com/vreyes01/JiggleStudio/releases) y ábrelo con doble clic.

Funciona en Chrome, Edge, Firefox y Safari recientes, en ordenador, tablet y móvil.

## Tu primera animación en 1 minuto

1. **Abre una imagen**: pulsa *Abrir imagen* o arrástrala a la ventana (PNG, JPG o WEBP; los PNG con fondo transparente se respetan).
2. Pulsa **Auto**. La app detecta el personaje, separa pelo, rostro y ropa, encuentra los ojos y crea las zonas con su movimiento.
3. Mira el resultado: las zonas ya se mueven en el modo en que estés. Si quieres una animación que se repita sin saltos, cambia a **Bucle**.
4. Pulsa **Exportar** y elige el formato.

> Auto funciona mejor con personajes sobre **fondo liso** o PNG recortados. Con fondos muy cargados puede equivocarse: en ese caso dibuja las zonas a mano (siguiente sección).

## Dibujar tus propias zonas

Una **zona** es la parte de la imagen que se mueve. Elige una herramienta en la barra izquierda y dibuja sobre la imagen:

| Tecla | Herramienta |
|---|---|
| `I` | Interactuar: tocar, agarrar y estirar la imagen |
| `V` | Seleccionar, mover, redimensionar y rotar zonas |
| `C` `R` `E` | Círculo, rectángulo, elipse |
| `P` | Polígono (clic en cada vértice, doble clic para cerrar) |
| `L` | Lazo: dibuja a mano alzada el contorno |

Cada zona puede ser:

- **Libre**: se mueve y rebota (pelo, ropa, orejas…).
- **Ancla**: se queda quieta y sujeta lo que tiene alrededor (rostro, el nudo de un globo…).

### Elegir cómo se mueve

Con una zona seleccionada, abre la pestaña **Zona**:

- **Presets**: *Gelatina, Resorte, Péndulo, Respiración, Viento, Latido, Parpadeo* y *Mirada*. Empieza por el que más se parezca a lo que quieres.
- **Rigidez**: cuánto vuelve a su sitio. **Amortiguación**: cuánto tarda en calmarse. **Masa**: lo pesada que se siente. **Rebote**: cuánto rebota al volver. **Borde suave**: lo difuminado que es el límite de la zona.
- **Excitador**: movimiento automático (suave, de golpe, aleatorio o latido) con su **Período**, **Intensidad** y **Fase**. Para colgar algo (mechón, oreja, pendiente) mueve el punto de giro a su raíz.
- **Sincronizar movimiento**: enlaza varias zonas en un grupo (A–D) para que se muevan juntas en la misma dirección.

Receta rápida para **ojos**: dibuja una elipse sobre cada ojo, elige el preset *Parpadeo* y enlázalas al mismo grupo.
Recetas para pelo, gelatina, tela y globo: [Guía de ajustes](docs/GUIA-DE-AJUSTES.md).

## Modos

- **Tiempo real**: la imagen reacciona a tu ratón o dedo. *Clic* = empujón, *arrastrar* = agarrar y estirar. Útil para probar cómo se siente.
- **Bucle**: la animación se mueve sola y se repite perfectamente. Elige la **duración**, los **FPS** y la **velocidad**; la app prepara el movimiento y lo cierra sin saltos (verás una barra de progreso al recalcular tras un cambio).

## Zoom y desplazamiento

Para trabajar los detalles: **rueda del ratón** (o pellizco en pantalla táctil) para acercar hasta 16×, botones **+ / − / Ajustar** abajo a la derecha, o las teclas `+` `−` `0`. Para moverte: **botón central** del ratón, **`Espacio` + arrastrar** o **dos dedos**.

## Exportar y guardar

| Opción | Resultado |
|---|---|
| **GIF** | animación para compartir en cualquier sitio; tres niveles de calidad/peso, se genera sin conexión |
| **WebM / MP4** | vídeo ligero (los formatos disponibles dependen de tu navegador) |
| **Secuencia PNG (ZIP)** | un PNG por fotograma, con transparencia, para editores de vídeo |
| **Captura PNG** | una imagen del fotograma actual |
| **Guardar / Cargar** | proyecto `.json` con tus zonas (puedes incluir la imagen dentro) para seguir más tarde |

Pulsa **Vista previa** para ver el resultado final sin cuadros ni guías.
Para exportar con fondo transparente usa un PNG transparente y activa *Fondo transparente* en la pestaña Exportar (en GIF la transparencia es de 1 bit: sin bordes suaves).

Prueba rápida: pulsa **Cargar** y abre [`examples/personaje-demo.json`](examples/personaje-demo.json).

## Atajos

| Atajo | Acción |
|---|---|
| `Espacio` | reproducir / pausa |
| `Ctrl+Z` · `Ctrl+Shift+Z` | deshacer · rehacer |
| `Ctrl+S` | guardar proyecto |
| Rueda · `+` `−` `0` | zoom · ajustar a la ventana |

## Preguntas frecuentes

**¿Se suben mis imágenes a algún sitio?** No. Todo se procesa en tu navegador y la app no necesita conexión a internet para funcionar, ni siquiera para exportar GIF.

**La imagen no carga.** Usa PNG, JPG o WEBP. Los HEIC/HEIF del iPhone no son compatibles: conviértelos a JPG antes. Si el problema continúa, [abre una incidencia](https://github.com/vreyes01/JiggleStudio/issues) con el mensaje de error y el navegador.

**Va lento o se entrecorta.** Baja la *Resolución de malla* o las *Iteraciones del solver* en la pestaña Escena, usa menos zonas, o prueba con una imagen más pequeña.

**La animación del bucle tiene un salto.** Baja la *Rigidez* o sube la *Amortiguación* de la zona que más se mueve y vuelve a calcular el bucle.

**Auto no detectó bien el personaje.** Sube o baja el *Detalle del análisis* en la pestaña Escena, prueba con la imagen sin fondo o dibuja las zonas a mano. Siempre puedes editar lo que crea.

**El GIF pesa demasiado.** En la pestaña Exportar elige *Calidad del GIF → Equilibrada* o *Pequeña* (paleta más reducida), baja el tamaño (por ejemplo 480 px) o los FPS, o acorta la duración. Para vídeo ligero usa WebM/MP4.

**El GIF sale con bordes duros.** El formato GIF solo admite transparencia total o nula; usa la secuencia PNG o un vídeo WebM si necesitas bordes suaves.

## Para desarrolladores

Código, build y pruebas: [docs/DESARROLLO.md](docs/DESARROLLO.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Contribuir](CONTRIBUTING.md).

## Licencia

[MIT](LICENSE) © 2026 vreyes01
