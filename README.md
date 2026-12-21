# boardgame-sdk

SDK para escribir juegos para [Boardgames-host](https://github.com/calli97/Boardgames-host).

Estado: **borrador del protocolo**. Por ahora solo existe `packages/protocol`.

| Paquete | Qué es | Estado |
|---|---|---|
| `@boardgames/protocol` | Tipos y validaciones compartidos: manifest, contrato de reglas, mensajes del iframe y del WebSocket | Borrador |
| `@boardgames/logic` | Ayudas para escribir reglas (`defineGame`, mazos, dados) | Pendiente |
| `@boardgames/react` | Hooks para la UI del juego (`useGameState`, `useMove`) | Pendiente |
| `template/` | Plantilla de juego con GitHub Action que publica el release `.zip` | Pendiente |

```bash
npm install
npm test
```

## El protocolo en una página

Un juego es un zip publicado en un GitHub Release, con:

```
boardgame.json        manifest (src/manifest.ts)
logic.js              reglas, bundle IIFE ES2017, corre en el host con goja
client/index.html     UI en React, corre en un iframe sandbox
client/assets/        imágenes, sonidos (opcional)
```

**Reglas** (`src/logic.ts`). El juego registra con `defineGame` cuatro funciones puras:

- `setup(ctx) → estado`
- `move(estado, jugador, jugada, ctx) → {ok, state} | {ok: false, error}`
- `view(estado, jugador | null) → vista` (lo que ve cada uno; `null` es espectador)
- `status(estado) → {phase: "playing", activePlayers} | {phase: "over", ranking}`

El estado es JSON y el host lo guarda después de cada jugada. La aleatoriedad
viene del host (`ctx.random`), sembrada y reproducible. No hay red, disco ni
timers.

**UI** (`src/iframe.ts`). Corre en `<iframe sandbox="allow-scripts">` sin
acceso al origen del host, y habla solo por `postMessage`:

```
juego → host  ready
host  → juego init        (quién soy, jugadores, opciones)
host  → juego state       (mi vista + status + seq)
juego → host  move        (moveId + jugada)
host  → juego moveResult  (ok o error, mismo moveId)
```

**WebSocket del host** (`src/ws.ts`). Interno del host (front ↔ servidor Go):
sala única con fases `lobby → installing → configuring → playing → results`.
Los juegos no lo usan.

`HOST_API = "1"` es la versión del protocolo; el manifest la declara en
`hostApi` y el host rechaza juegos que pidan otra.

## Diferencias con los docs de diseño

- El manifest apunta a `logic.js` (goja, D-11), no a `logic.wasm`.
