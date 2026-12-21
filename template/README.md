# Juego para BoardGames

Hecho desde la plantilla de [boardgame-sdk](https://github.com/calli97/boardgame-sdk).

```bash
npm install
npm run dev      # host de prueba en el navegador: cambiá de jugador arriba
npm test         # reglas con @boardgames/testing
npm run build    # dist/: boardgame.json, logic.js, client/
```

- Reglas: `src/logic/game.ts` (corren en el host con goja: sin `Math.random`,
  `Date.now`, red ni timers; la aleatoriedad es `ctx.random`).
- UI: `src/client/` con `useGame()` de `@boardgames/react`. Corre en un iframe
  sin red ni cookies: todo pasa por `sendMove` y la vista que manda el host.
- `view` decide qué ve cada jugador: nunca mandar información oculta.

## Publicar

1. Subir la versión en `boardgame.json` (y `package.json`).
2. `git tag v0.2.0 && git push --tags`.
3. La Action `release` prueba, compila, verifica que el tag coincida con la
   versión, arma `<id>-boardgame-<versión>.zip` y crea el GitHub Release.
4. En el host: elegir el juego con `usuario/repo`.

`bgh validate dist` (con el host compilado) carga `logic.js` en goja, igual que
al instalarlo.
