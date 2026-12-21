import { useGame } from "@boardgames/react";
import type { Move, View } from "../logic/game.ts";

export function App() {
  const g = useGame<View, Move>();
  if (!g.ready || !g.view) return <p className="muted">Cargando…</p>;
  const v = g.view;
  return (
    <main>
      <h1>Carrera de dados</h1>
      <p className="muted">Primero en llegar a {v.meta} gana.</p>
      <ul className="players">
        {g.players.map((p) => (
          <li key={p.id} className={v.turn === p.id && !v.winner ? "turn" : ""}>
            <span>{p.name}{p.id === g.me ? " (vos)" : ""}</span>
            <b>{v.scores[p.id] ?? 0}</b>
          </li>
        ))}
      </ul>
      {v.last && <p>{g.nameOf(v.last.player)} sacó un <b>{v.last.roll}</b>.</p>}
      {v.winner ? (
        <p className="big">🏆 Ganó {g.nameOf(v.winner)}</p>
      ) : g.me ? (
        <button disabled={!g.myTurn || g.busy} onClick={() => g.sendMove({ type: "tirar" })}>
          {g.myTurn ? "Tirar el dado" : "Esperá tu turno"}
        </button>
      ) : (
        <p className="muted">Estás mirando.</p>
      )}
      {g.lastError && <p className="error">{g.lastError.message}</p>}
    </main>
  );
}
