import type { Json, PlayerID } from "@boardgames/protocol";
import { MatchError, type TestMatch } from "./match.js";

function wordRe(s: string): RegExp {
  const esc = s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(?:^|[^A-Za-z0-9_])" + esc + "(?![A-Za-z0-9_]|\\.\\d)");
}

/** Rutas dentro de `value` donde aparece `secret` (igualdad JSON). */
export function findIn(value: unknown, secret: Json, path = "$"): string[] {
  const out: string[] = [];
  const target = JSON.stringify(secret);
  const walk = (v: unknown, p: string) => {
    if (JSON.stringify(v) === target) {
      out.push(p);
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
    else if (v && typeof v === "object") for (const k of Object.keys(v)) walk((v as Record<string, unknown>)[k], `${p}.${k}`);
    else if (typeof v === "string" && typeof secret === "string" && secret.length >= 2 && v !== secret && wordRe(secret).test(v)) {
      // también dentro de textos ("tenés el o1"), como palabra entera: "b1"
      // no aparece en "b10" ni en "b1.2".
      out.push(p + " (texto)");
    }
  };
  walk(value, path);
  return out;
}

/**
 * Chequea que nadie vea lo privado de otro. `privateOf(state, player)`
 * devuelve los valores que solo `player` puede ver (sus cartas, por
 * ejemplo). Se mira la vista de cada otro jugador y la del espectador.
 */
export function checkNoLeaks<S extends Json, M extends Json, V extends Json>(
  m: TestMatch<S, M, V>,
  privateOf: (state: S, player: PlayerID) => readonly Json[],
) {
  const state = m.state;
  const viewers: (PlayerID | null)[] = [...m.players.map((p) => p.id), null];
  const views = new Map(viewers.map((v) => [v, m.view(v)] as const));
  const problems: string[] = [];
  for (const owner of m.players) {
    const secrets = privateOf(state, owner.id);
    for (const viewer of viewers) {
      if (viewer === owner.id) continue;
      for (const s of secrets) {
        const at = findIn(views.get(viewer), s);
        if (at.length) problems.push(`${viewer ?? "espectador"} ve ${JSON.stringify(s)} de ${owner.id} en ${at.join(", ")}`);
      }
    }
  }
  if (problems.length) throw new MatchError("información oculta filtrada:\n" + problems.slice(0, 20).join("\n"));
}
