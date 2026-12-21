import { IFRAME_PROTOCOL, isGameToHost, type GameLogic, type Json, type OptionValues, type Player, type PlayerID } from "@boardgames/protocol";
import { TestMatch, makePlayers } from "@boardgames/testing/browser";

export interface DevHarnessOptions {
  /** Las reglas, importadas del código fuente (lo que exporta defineGame). */
  game: GameLogic<any, any, any>;
  players?: number | Player[];
  options?: OptionValues;
  seed?: string;
  /** URL de la UI dentro del iframe. Por defecto, esta misma página con ?bg-frame. */
  src?: string;
  /** Dónde montar. Por defecto document.body. */
  root?: HTMLElement;
}

/** true si esta página es la UI dentro del iframe del harness (o del host real). */
export function insideFrame(): boolean {
  return window.parent !== window;
}

/**
 * Host de prueba para desarrollar la UI sin Boardgames-host: corre las reglas
 * en la página (con @boardgames/testing, aleatoriedad sembrada) y muestra la
 * UI en un iframe. Se puede cambiar de jugador para probar cada vista.
 *
 * Diferencia con el host real: el iframe no tiene sandbox (el servidor de
 * Vite no atiende pedidos de un origen opaco). La UI no tiene que depender
 * de eso: en el host real no hay cookies, red ni acceso al padre.
 */
export function startDevHarness(o: DevHarnessOptions) {
  const root = o.root ?? document.body;
  const players = typeof o.players === "object" ? o.players : makePlayers(o.players ?? 2);
  let seed = o.seed ?? "dev";
  let match = new TestMatch<any, any, any>(o.game, { players, options: o.options ?? {}, seed });
  let viewer: PlayerID | null = players[0]?.id ?? null;
  let follow = true;
  let error = "";

  root.innerHTML = "";
  const bar = el("div", "display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;padding:.5rem;background:#222;color:#eee;font:14px system-ui");
  const select = el("select") as HTMLSelectElement;
  const followBox = el("input") as HTMLInputElement;
  followBox.type = "checkbox";
  followBox.checked = true;
  const followLabel = el("label", "display:flex;gap:.25rem;align-items:center");
  followLabel.append(followBox, "seguir al que le toca");
  const restart = el("button");
  restart.textContent = "Nueva partida";
  const showState = el("button");
  showState.textContent = "Ver estado";
  const info = el("span", "flex:1;min-width:12rem");
  bar.append("Viendo como:", select, followLabel, restart, showState, info);
  const frame = el("iframe", "width:100%;height:calc(100vh - 3rem);border:0;display:block;background:#fff") as HTMLIFrameElement;
  const pre = el("pre", "display:none;position:fixed;right:0;top:3rem;bottom:0;width:min(40rem,90vw);overflow:auto;background:#111;color:#9f9;margin:0;padding:1rem;font-size:12px;z-index:9");
  root.append(bar, frame, pre);
  root.style.margin = "0";

  const options = [...players.map((p) => [p.id, `${p.name} (${p.id})`]), ["", "espectador"]];
  for (const [v, t] of options) {
    const opt = document.createElement("option");
    opt.value = v!;
    opt.textContent = t!;
    select.append(opt);
  }

  const post = (m: unknown) => frame.contentWindow?.postMessage(m, "*");
  const sendAll = () => {
    post({ protocol: IFRAME_PROTOCOL, type: "init", gameId: "dev", gameVersion: "0.0.0", me: viewer, players, options: match.options, locale: navigator.language || "es-AR" });
    sendState();
  };
  const sendState = () => {
    let view: Json;
    try {
      view = match.view(viewer);
      const status = match.status();
      post({ protocol: IFRAME_PROTOCOL, type: "state", view, status, seq: match.seq });
      info.textContent = (status.phase === "over" ? "Terminó: " + JSON.stringify(status.ranking) : "Mueve: " + status.activePlayers.join(", ")) + (status.label ? " · " + status.label : "") + (error ? " · ⚠ " + error : "");
    } catch (e) {
      info.textContent = "⚠ " + (e as Error).message;
    }
    if (pre.style.display !== "none") pre.textContent = JSON.stringify(match.state, null, 2);
  };
  const setViewer = (v: PlayerID | null) => {
    viewer = v;
    select.value = v ?? "";
    sendAll();
  };

  window.addEventListener("message", (ev) => {
    if (ev.source !== frame.contentWindow || !isGameToHost(ev.data)) return;
    const m = ev.data;
    if (m.type === "ready") sendAll();
    if (m.type === "resize") frame.style.height = Math.max(120, m.height) + "px";
    if (m.type === "move") {
      error = "";
      if (!viewer) {
        post({ protocol: IFRAME_PROTOCOL, type: "moveResult", moveId: m.moveId, ok: false, error: { code: "spectator", message: "los espectadores no mueven" } });
        return;
      }
      try {
        const r = match.move(viewer, m.move as Json);
        post({ protocol: IFRAME_PROTOCOL, type: "moveResult", moveId: m.moveId, ...r });
      } catch (e) {
        error = (e as Error).message;
        console.error(e);
        post({ protocol: IFRAME_PROTOCOL, type: "moveResult", moveId: m.moveId, ok: false, error: { code: "engine_error", message: error } });
      }
      // Primero la jugada vista por quien la hizo, para que se vea su animación.
      sendState();
      const st = match.status();
      if (follow && st.phase === "playing" && st.activePlayers.length && !st.activePlayers.includes(viewer)) setViewer(st.activePlayers[0]!);
    }
  });
  select.onchange = () => setViewer(select.value || null);
  followBox.onchange = () => (follow = followBox.checked);
  restart.onclick = () => {
    seed = "dev-" + Math.floor(Math.random() * 1e9);
    match = new TestMatch<any, any, any>(o.game, { players, options: o.options ?? {}, seed });
    error = "";
    setViewer(players[0]?.id ?? null);
  };
  showState.onclick = () => {
    pre.style.display = pre.style.display === "none" ? "block" : "none";
    sendState();
  };

  const u = new URL(o.src ?? location.href);
  u.searchParams.set("bg-frame", "1");
  frame.src = u.toString();
  select.value = viewer ?? "";
}

function el(tag: string, style = ""): HTMLElement {
  const e = document.createElement(tag);
  if (style) e.setAttribute("style", style);
  return e;
}
