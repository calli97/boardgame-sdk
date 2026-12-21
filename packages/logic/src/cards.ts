/**
 * Baraja española. Las cartas son strings cortos, cómodos para guardar en el
 * estado (JSON) y comparar: palo + número ("o1" = as de oros, "e12" = rey de
 * espadas) y "J1", "J2" para los comodines. Con más de un mazo se agrega la
 * copia: "o1.2" es el as de oros del segundo mazo.
 */

export type Suit = "o" | "c" | "e" | "b";

export const SUITS: readonly Suit[] = ["o", "c", "e", "b"];

export const SUIT_NAMES: Readonly<Record<Suit, string>> = { o: "oros", c: "copas", e: "espadas", b: "bastos" };

export type Card =
  | { id: string; joker: false; suit: Suit; rank: number; copy: number }
  | { id: string; joker: true; n: number; copy: number };

export interface DeckOptions {
  /** 40 (sin 8 ni 9) o 48 cartas. Por defecto 48. */
  size?: 40 | 48;
  /** Comodines por mazo: 0, 1 o 2. Por defecto 0. */
  jokers?: number;
  /** Cuántos mazos juntar. Por defecto 1. */
  copies?: number;
}

/** Números de un mazo de ese tamaño, en orden. */
export function ranks(size: 40 | 48 = 48): number[] {
  const out: number[] = [];
  for (let r = 1; r <= 12; r++) if (size === 48 || (r !== 8 && r !== 9)) out.push(r);
  return out;
}

/** Ids de todas las cartas, en orden (sin mezclar: mezclar con ctx.random.shuffle). */
export function spanishDeck(o: DeckOptions = {}): string[] {
  const size = o.size ?? 48;
  const jokers = o.jokers ?? 0;
  const copies = o.copies ?? 1;
  if (size !== 40 && size !== 48) throw new Error("spanishDeck: size tiene que ser 40 o 48");
  if (!(jokers >= 0 && jokers <= 2) || jokers % 1 !== 0) throw new Error("spanishDeck: jokers de 0 a 2");
  if (!(copies >= 1 && copies <= 4) || copies % 1 !== 0) throw new Error("spanishDeck: copies de 1 a 4");
  const out: string[] = [];
  for (let c = 1; c <= copies; c++) {
    const suffix = copies > 1 ? "." + c : "";
    for (const s of SUITS) for (const r of ranks(size)) out.push(s + r + suffix);
    for (let j = 1; j <= jokers; j++) out.push("J" + j + suffix);
  }
  return out;
}

const CARD_RE = /^(?:([ocebOCEB])(1[0-2]|[1-9])|J([12]))(?:\.([1-4]))?$/;

/** Lee un id de carta; null si no es válido. */
export function parseCard(id: string): Card | null {
  const m = CARD_RE.exec(id);
  if (!m) return null;
  const copy = m[4] ? Number(m[4]) : 1;
  if (m[3]) return { id, joker: true, n: Number(m[3]), copy };
  return { id, joker: false, suit: m[1]!.toLowerCase() as Suit, rank: Number(m[2]), copy };
}

/** Como parseCard, pero tira error si el id no es válido. */
export function card(id: string): Card {
  const c = parseCard(id);
  if (!c) throw new Error("carta inválida: " + id);
  return c;
}

export function isJoker(id: string): boolean {
  return /^J[12](?:\.\d)?$/.test(id);
}

const RANK_NAMES: Record<number, string> = { 1: "as", 10: "sota", 11: "caballo", 12: "rey" };

/** Nombre para mostrar: "as de oros", "7 de copas", "comodín". */
export function cardName(id: string): string {
  const c = card(id);
  if (c.joker) return "comodín";
  return (RANK_NAMES[c.rank] ?? String(c.rank)) + " de " + SUIT_NAMES[c.suit];
}

/**
 * Siguiente número en un mazo de ese tamaño (en el de 40, al 7 le sigue la
 * sota, 10). null después del 12.
 */
export function nextRank(rank: number, size: 40 | 48 = 48): number | null {
  if (rank >= 12) return null;
  if (size === 40 && rank === 7) return 10;
  return rank + 1;
}

/** Ordena ids por palo (o, c, e, b) y número; los comodines al final. */
export function sortCards(ids: readonly string[]): string[] {
  const key = (id: string) => {
    const c = card(id);
    return c.joker ? 1000 + c.n * 10 + c.copy : SUITS.indexOf(c.suit) * 100 + c.rank * 5 + c.copy;
  };
  return ids.slice().sort((a, b) => key(a) - key(b));
}
