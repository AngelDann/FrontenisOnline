---
description: Guía agéntica de UI/UX, sistema visual, HUD, controles y responsividad para Frontenis Online 3D.
---

# Frontenis Online 3D — Guía Agéntica de UI/UX y Estilos

Este documento define las reglas obligatorias de interfaz, experiencia de usuario y estilo visual del proyecto. Todo cambio o nueva pantalla en `client/` debe respetar estas normas sin necesidad de repetirlas en cada solicitud.

---

## 1. Principios de Diseño (No Negociables)

Basados en psicología cognitiva aplicada a videojuegos (*The Gamer's Brain* / GDC) y referentes deportivos arcade/competitivos (*Rocket League*, *Nintendo Switch Sports*, *TopSpin*, *Mario Tennis*):

1. **Carga cognitiva mínima (3–4 elementos):** Nunca saturar la pantalla con más de 3–4 focos de información simultáneos. Priorizar el procesamiento pre-atentivo (icono, forma, color, movimiento) sobre la lectura de texto.
2. **Regla de las 3 palabras:** Ningún botón, pill o señal in-game debe superar 1–3 palabras. Si un icono o glifo comunica la acción por sí solo, usar **0 palabras**.
3. **Glanceability (< 0.5 s):** El marcador, quién saca y el estado del set deben entenderse de un vistazo periférico.
4. **Visibilidad contextual (*Show-on-Demand*):** Ocultar todo elemento que no sea relevante en el instante actual (estamina al 100%, barra de fuerza sin cargar, pistas de controles, toast de música pasados unos segundos).
5. **Escena 3D protagonista:** El canvas 3D es el centro visual. Prohibido el copy promocional tipo landing page web o bloques largos de párrafos sobre la cancha.
6. **Cero jerga técnica en UI:** Nunca mostrar al usuario textos como `WSS`, `Socket.IO`, `Three.js`, `React`, `Pipeline 12 pasos`, `GTAO`, `backend en :3001`, `"Sin base de datos"` o `"Cuenta temporal"`.
7. **Cero duplicación 3D ↔ 2D:** Si el mundo 3D ya comunica un evento (calidad del golpe en `BallRenderer`, retícula en frontis/pared izquierda, aro de bote, partículas), el HUD 2D no debe repetirlo.

---

## 2. Sistema Visual y Tokens de Estilo

Definidos en `client/tailwind.config.js` y `client/src/index.css`.

### Paleta semántica (Color + Forma accesible)
Nunca depender únicamente del color: acompañar cada estado con silueta/icono consistente.

| Significado | Token / Color | Forma / Icono |
| :--- | :--- | :--- |
| **Primario / CTA / Derecha / Equipo A** | `limefront` (`#d9ff3f`) | `▶` / `ChevronRight` |
| **Revés / Efecto + / Online** | `cyan-300` / `cyan-400` (`#22d3ee`) | `◀` / `↙` / `Sparkles` |
| **Globo / Salto / Remate / Pasa** | `amber-300` / `amber-400` (`#fbbf24`) | `▲` / `ArrowUp` / `Flame` |
| **Salvar (Plancha) / Falta / Peligro** | `rose-400` / `rose-500` (`#f43f5e`) | `Shield` / `AlertTriangle` / `✕` |
| **Equipo B (rival)** | `orange-400` (`#fb923c`) | Aro / badge naranja |
| **Duplicado 3D en equipos distintos** | Silueta `BackSide` **azul** (`#3b82f6`, Eq. A) y **roja** (`#ef4444`, Eq. B) | Contorno continuo 3D |
| **Duplicado 3D en el mismo equipo** | Uno normal (priorizando jugador local) y el repetido **opaco/atenuado** (`opacity: 0.58` + tinte desaturado) | En `PlayerMesh.ts` |

### Superficies, tipografía y movimiento
- **Vidrio HUD:** usar `.hud-glass` (`rgba(12, 20, 34, 0.78)` + `blur(14px)` + borde `white/14`) y `.hud-glass-bright` para tarjetas destacadas.
- **Contraste sobre 3D:** cualquier botón translúcido flotando sobre la cancha (especialmente en móvil) debe conservar **respaldo oscuro translúcido (`bg-slate-950/65–70`)** + borde semántico vivo + `drop-shadow` en icono/etiqueta para seguir siendo legible frente a cielo, rejas o público claro.
- **Tipografía:**
  - `font-display` (*Space Grotesk*): títulos, marcadores (`tabular-nums`), CTAs.
  - `font-sans` (*Inter*): micro-etiquetas y descripciones breves.
  - `font-mono`: porcentajes, ping, códigos de sala y *keycaps*.
- **Animaciones:** rápidas (`≤ 200 ms`, `.animate-pop-in`, `.animate-shake-x`).
- **Regla CSS de centrado:** **nunca** combinar `-translate-x-1/2` en el mismo elemento que `.animate-pop-in` (la animación sobreescribe `transform`). Centrar siempre con un contenedor padre `fixed inset-x-0 flex justify-center pointer-events-none`.

---

## 3. Reglas por Pantalla y Componente

### A. HUD en Partido (`client/src/components/GameHUD.tsx`)
- **Superior centro:** un único **Scorebug estilo TV broadcast** (avatares, nombres cortos, marcador `tabular-nums`, bolita luminosa de saque junto al sacador, pips de sets y latencia solo en online). Micro-chip de `km/h` y `×racha` debajo solo en rally activo.
- **Superior izquierda:** vacía por defecto. Solo muestra la brújula compacta en 1P/360° y el toast fugaz de música al cambiar de pista.
- **Superior derecha:** máximo **3 iconos** (`1P/3P`, `?` controles, `Pausa`). Audio, música, ajustes, banda sonora, reglas y salida viven dentro de `PauseModal.tsx` (`Esc`).
- **Centro (zona foveal):** siempre libre. Solo banners breves (`¡PUNTO!`, `RIVAL`, `PASA · 1 / 2`).
- **Inferior contextual:**
  - **Estamina:** invisible al 100%; barra fina con icono `⚡` y marca de 50% (umbral de salto/plancha) solo al correr, saltar, recuperarse o agotarse.
  - **Carga de fuerza:** visible únicamente en `serve_ready` (con símbolos `✕ ✓ ★ ⚡`) o mientras se mantiene pulsado en rally.
  - **Señales de lado (`◀` / `▶`):** visibles con glifos en PC; **ocultas cuando los controles táctiles están activos** (en móvil los propios botones destacan el lado).
  - **Pista rápida `[H] ?`:** solo en PC (oculta cuando `touchControlsActive` está activo).

### B. Controles y Glifos (`InputGlyph.tsx`, `ControlsOverlay.tsx`, `SettingsModal.tsx`)
- **Prohibido hardcodear texto de teclas** (`"Mantén Clic Izq"`). Resolver siempre con `<ActionGlyph />`, `<BindingGlyph />`, `<KeyCap />`, `<MouseGlyph />` o `<PadGlyph />` para reflejar el esquema activo y remapeos personalizados.
- Usar `<ToggleSwitch />` en lugar de botones de texto `"Activo" / "Apagado"`.
- `SettingsModal.tsx` siempre organizado en **3 pestañas icónicas** (`Controles`, `Video`, `Audio`), sin columnas infinitas de texto.

### C. Menús, Equipamiento 3D y Lobby Online
- **Menú principal (`MainMenu.tsx`):** revelación progresiva (L0 limpio): tarjetas primarias (`VS COM`, `ONLINE`, `EQUIPAMIENTO` con resumen activo `Personaje · Raqueta · Cancha`), fila secundaria de 3 iconos (`Tutorial`, `Reglas`, `Ajustes`), utilidades compactas arriba y mini reproductor abajo a la derecha.
- **Equipamiento 3D (`LoadoutScreen.tsx` + `FrontenisScene.renderShowcase`):**
  - 3 zonas flotantes sobre el canvas 3D: catálogo de elementos disponibles con contadores a la izquierda (`Personajes`, `Raquetas`, `Canchas`), escenario 3D central libre con rotación interactiva 360°, e inspector de stats a la derecha.
  - Mostrar stats combinados (`Velocidad`, `Potencia`, `Estamina`, `Control`) con base + delta de raqueta + porcentaje final + badge `TOPE` + tarjeta de `Sinergia`, y vista previa en vivo al hacer hover.
  - Las canchas deben mostrar siempre el indicador **`Neutral`** (sin cambios en stats).
- **Lobby Online (`LobbyScreen.tsx`):**
  - Mostrar personaje y raqueta de cada jugador/bot en la sala y botón directo a Equipamiento (regresando a la sala al confirmar).
  - Sincronizar cambios de perfil/equipamiento en vivo con el servidor (`profile:set` → `room:updated`).
  - Indicar previamente en los slots si hay personajes duplicados (`Azul`/`Rojo` entre equipos distintos, `Opaco` en el mismo equipo).
- **Perfil (`ProfileSetupModal.tsx`), Tutorial (`TutorialOverlay.tsx`) y Reglas (`RulesModal.tsx`):**
  - Perfil enfocado solo a identidad (nombre, emblema, uniforme) con acceso directo a Equipamiento 3D.
  - Tutorial en tarjeta compacta con puntos de progreso y glifos SVG, sin solapar el scorebug.
  - Reglas como infografía (diagrama SVG de cancha + micro-tarjetas escaneables, medidas unificadas `11 cuadros · 40 m`).

---

## 4. Controles Móviles, Tablet y Responsividad

Archivos clave: `client/src/lib/touchLayout.ts`, `client/src/lib/mobile.ts`, `client/src/components/TouchControls.tsx`, `client/src/components/TouchLayoutEditor.tsx`.

1. **Perfiles independientes por formato (`TouchFormFactor`):**
   - `phone-landscape`: arco panorámico para celular horizontal; escala automática más compacta si el lado corto es `< 400 px`.
   - `phone-portrait`: clúster compacto en zona inferior con separación horizontal limpia y barra `SAQUE` elevada (`pb-64` en `GameHUD.tsx`) para no chocar con los botones.
   - `tablet` (lado corto `≥ 600 px` y largo `≥ 820 px`): clústeres agrupados cerca de las esquinas inferiores al alcance ergonómico del pulgar, evitando estirar botones hacia la mitad superior.
2. **Personalización obligatoria en Ajustes:**
   - Modo (`Auto / Sí / No`), sliders globales de **Tamaño** (`70%–140%`) y **Opacidad** (`25%–100%`), presets (`Diestro`, `Zurdo`, `Compacto`) y acceso al **Editor táctil a pantalla completa** (`TouchLayoutEditor.tsx`).
   - El editor permite arrastrar cualquier control con `pointerCapture`, ajustar tamaño/opacidad individual o global, mover su barra arriba/abajo para pantallas bajas (`≤ 375 px`) y guarda cada formato por separado en `localStorage`.
3. **Feedback táctil en juego:**
   - Anillo radial SVG de carga en botones de golpe (`Derecha/Sacar`, `Revés`, `Globo`), anillo de recuperación de estamina (0–50%) en `Saltar` y `Salvar`, indicador de sprint (`⚡`) al borde del joystick y zona libre de apuntado/cámara detrás de los botones.

---

## 5. Checklist de Verificación para Cambios de UI

Antes de dar por terminado cualquier cambio de interfaz:
1. Comprobar que no haya párrafos innecesarios, jerga técnica ni texto redundante con señales 3D.
2. Verificar que toda tecla/botón use `InputGlyph` en lugar de texto plano.
3. Confirmar contraste legible de botones translúcidos sobre fondos 3D claros y oscuros.
4. Ejecutar compilación y pruebas:
   - `npm run build --workspace=@frontenis/client`
   - `npm run build --workspace=@frontenis/server` (si hubo cambios online)
   - `npm test --workspace=@frontenis/shared`
5. Para cambios visuales relevantes, verificar en navegador en escritorio (`1280×800`) y, si toca controles/HUD, en móvil horizontal (`900×430` / `740×360`), tablet (`1024×768`) y móvil vertical (`390×844`) asegurando `0` errores de consola y `0` solapamientos.
