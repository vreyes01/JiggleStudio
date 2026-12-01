# Guía de ajustes

Puntos de partida (elige el preset más cercano y afina). Los porcentajes son los de los deslizadores de la pestaña **Zona**.

| Material | Preset base | Rigidez | Amortiguación | Masa | Rebote | Propagación | Volumen | Excitador |
|---|---|---|---|---|---|---|---|---|
| **Pelo** | Viento / Péndulo | 20–35 % | 15–25 % | baja | 50–70 % | 40–60 % | bajo | pivote en la raíz; *Más en la punta* alto; *Onda* > 0 para que el movimiento viaje |
| **Gelatina** | Gelatina | 35–45 % | 25–30 % | media | 55–65 % | ~30 % | 60–80 % | ninguno (se mueve al tocarla) o pulso suave |
| **Tela / ropa** | Respiración o Viento | 15–30 % | 25–35 % | baja | 20–40 % | 50–70 % | 0–20 % | onda con retardo espacial; ancla en los bordes que sujetan |
| **Globo** | Latido / Respiración | 30–45 % | 20–25 % | baja | 40–60 % | 20–30 % | 80–100 % | radial, amplitud pequeña; ancla en el nudo |
| **Ojos** | Parpadeo / Mirada | 80 % | ~30 % | baja | 10 % | bajo | 0 % | aplastar + pulso (parpadeo) o lineal + ruido (mirada) |

## Consejos

- **Borde suave**: sube el valor para que la zona se funda con el resto; si ves costuras en el contorno, auméntalo.
- **Anclas**: pon un ancla sobre lo que no debe moverse (rostro, nudo, costuras) y deja libre lo que cuelga.
- **Péndulo / giro**: mueve el pivote (punto de giro) a la raíz de la parte que cuelga (mechón, oreja, pendiente).
- **Bucle**: da a las zonas períodos que dividan la duración (la app los ajusta a `T/n`); usa *Fase* distinta para que no se muevan a la vez.
- **Parpadeo**: coloca una zona sobre cada ojo y enlázalas en el mismo grupo para que cierren a la vez; con una *Fase* distinta se vuelve asimétrico.
- **Rendimiento**: baja la *Resolución de malla* o las *Iteraciones del solver* en equipos modestos; con zoom alto, el lienzo se limita a 2048 px.
- Si un movimiento no cierra el bucle, baja la *Rigidez* o súbele la *Amortiguación* a esa zona: rigideces extremas pueden volver caótico el sistema.
