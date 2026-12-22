# boardgame-sdk

SDK para escribir juegos para [Boardgames-host](https://github.com/calli97/Boardgames-host).

| Paquete | Qué es |
|---|---|
| `@boardgames/protocol` | Tipos y validaciones compartidos: manifest, contrato de reglas, mensajes del iframe y del WebSocket |
| `@boardgames/logic` | Para el `logic.js`: `defineGame`, baraja española, turnos, ayudas inmutables. ES2017 sin APIs de Node |
| `@boardgames/testing` | Probar las reglas sin el host: aleatoriedad sembrada, llamadas como el host, chequeo de información oculta, partidas al azar |
| `@boardgames/react` | `useGame()` y `useAnimatedGame()` para la UI del juego, y un host de prueba (`@boardgames/react/dev`) para desarrollar sin Boardgames-host |
| `template/` | Plantilla de juego: reglas + UI + tests + GitHub Action que publica el `.zip` |

```bash
npm install
npm run build
npm test
bash scripts/check-template.sh   # prueba la plantilla contra el SDK local
```

## Cómo un juego usa el SDK (sin npm)

Los paquetes no están en el registro de npm. Cada versión del SDK es un tag
`vX.Y.Z`; la Action `release` compila, prueba y adjunta un `.tgz` por paquete
al GitHub Release. Un juego los pide por URL:

```json
"@boardgames/logic": "https://github.com/calli97/boardgame-sdk/releases/download/v0.3.0/boardgames-logic-0.3.0.tgz"
```

Las dependencias entre paquetes del SDK ya vienen apuntando a las URLs del
mismo release (`scripts/pack-release.mjs`), y el `package-lock.json` del juego
guarda el hash de cada `.tgz`. Para que esto funcione, el repo del SDK tiene
que ser público (o la instalación necesita acceso con token).

Publicar en npm es una decisión pendiente: si se hace, los juegos cambian las
URLs por versiones (`"@boardgames/logic": "^0.1.0"`) y nada más.

Para probar un juego contra el SDK sin publicar: `SDK_LOCAL=1 node
scripts/pack-release.mjs` arma los `.tgz` en `release/` con dependencias
`file:` entre ellos, y el juego los instala con `file:/ruta/release/...tgz`.

## Escribir un juego

1. Copiar `template/` a un repo nuevo (cambiar `id`, `name` y `version` en
   `boardgame.json` y `name` en `package.json`).
2. Reglas en `src/logic/game.ts` con `defineGame`; tests con
   `@boardgames/testing` (`npm test`).
3. UI en `src/client/` con `useGame()`. `npm run dev` abre el host de prueba:
   corre las reglas en la página y deja cambiar de jugador.
4. `npm run build` deja `dist/` (boardgame.json, logic.js IIFE ES2017,
   client/) y prueba que `logic.js` cargue como en el host. Con el host
   compilado, `bgh validate dist` lo carga en goja de verdad.
5. Subir la versión en `boardgame.json` y `package.json`, y pushear el tag
   `vX.Y.Z`: la Action arma el zip y crea el release. El host lo instala con
   `usuario/repo`.

### Animaciones

`useAnimatedGame(plan)` es `useGame()` más una cola: cuando alguien juega
(uno mismo u otro), `view` sigue mostrando el estado anterior hasta que termina
la animación, y las jugadas seguidas esperan su turno. No cambia el protocolo
ni las reglas; un juego que no la usa sigue igual.

```tsx
type Efecto = { tipo: "dado"; valor: number };
// Compara dos vistas seguidas: qué animar, o null para pasar directo.
const plan = (prev: View, next: View): Efecto | null =>
  prev.phase === "tirar" ? { tipo: "dado", valor: next.last!.roll } : null;

const g = useAnimatedGame<View, Move, Efecto>(plan);
{g.animation && <Dado key={g.animation.id} valor={g.animation.effect.valor} onEnd={g.animation.done} />}
```

- Mientras dura, `g.busy` es true (los botones quedan deshabilitados) y
  `g.animation.prev` / `next` tienen las dos vistas.
- Cuando termina, le avisa al host (`shown`) que ese estado ya se ve: recién ahí
  el host cambia el turno de la barra y muestra el resultado (desde el host 0.3.1).
- Hay que llamar a `done()` al terminar. Si no llega, sigue sola a los 6 s
  (`timeoutMs`).
- No se anima al entrar, recargar o reconectarse, con la pestaña oculta, con
  "reducir movimiento" en el sistema, ni si hay más de 3 jugadas esperando.
- El SDK no trae librería de animación: Ludo y Chinchón usan
  [Motion](https://motion.dev) (`motion/react-m` con `LazyMotion`). Los dibujos
  van en SVG dentro del bundle; la CSP del host no deja cargar nada de afuera.

### Aleatoriedad en `@boardgames/testing`

Mismo contrato que `ctx.random` del host: `int(n)` uniforme en [0, n) con n
entero de 1 a 2^31-1 (si no, error), `die(s=6)` = `int(s)+1`, `shuffle`
Fisher-Yates desde el final con `int(i+1)`. Si una jugada se rechaza, el
generador vuelve atrás (como en el host). El generador es sfc32 sembrado con
un string, no el ChaCha8 del host: los mismos rangos y la misma uniformidad,
pero no los mismos números.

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
- `@boardgames/react` expone `useGame()` (estado, `sendMove`, `myTurn`,
  `lastError`) en lugar de `useGameState` / `useMove` por separado.
