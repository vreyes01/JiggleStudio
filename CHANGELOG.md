# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versionado [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

### Mejorado
- **Exportación de GIF rehecha** con un codificador propio: paleta global (sin parpadeo de color), fotogramas diferenciales, LZW optimizado, tres niveles de calidad y **sin dependencias de red** (antes cargaba `gif.js` desde un CDN).

### Mejorado
- **Herramienta de agarre**: el área agarrada sigue al cursor con una caída suave y su alcance crece al estirar; se eleva hacia el espectador con perspectiva y sombreado 3D (control *Efecto 3D del agarre*), con un pequeño rebote al soltar. El cursor muestra el punto de origen, la cuerda hasta el cursor y el alcance real.

### Cambiado
- El botón **Auto** ya no cambia automáticamente al modo Bucle: conserva el modo actual.

## [1.0.0] — 2026-12-01

### Añadido
- Animación de imágenes con física de gelatina: malla ~60×60 (configurable), Verlet/XPBD con restricciones estructurales, de cizalla, de flexión y de volumen.
- Zonas: círculo, rectángulo, elipse, polígono y lazo; libres o ancla; rigidez, amortiguación, masa, rebote y borde suave por zona.
- Presets: Gelatina, Resorte, Péndulo, Respiración, Viento, Latido, **Parpadeo** y **Mirada** (ojos).
- **Sincronización** de zonas por grupos (A–D): las zonas enlazadas se mueven en la misma dirección.
- Modo tiempo real (agarrar, estirar, empujar) y **modo Bucle** con excitadores (seno, pulso, ruido, latido), calentamiento hasta régimen periódico y cierre perfecto del bucle.
- **Modo Auto**: separa el sujeto, segmenta regiones de color, detecta ojos y crea zonas con su movimiento; nivel de detalle configurable.
- Zoom (rueda, pellizco, botones, atajos `+ − 0`) y desplazamiento (botón central, `Espacio`+arrastrar, dos dedos).
- Exportación: GIF, WebM/MP4, secuencia PNG en ZIP (transparente), captura PNG y proyecto JSON (con imagen incrustada opcional).
- Deshacer/rehacer, vista previa sin superposiciones, interfaz responsive y táctil.
- Build reproducible a un único `dist/index.html`, pruebas unitarias del motor y pruebas e2e con Playwright, CI en GitHub Actions.
