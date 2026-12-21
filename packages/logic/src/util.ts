/**
 * Ayudas para actualizar el estado sin mutarlo (move no debe modificar el
 * estado que recibe: el host lo congela en algunos casos y lo reutiliza si
 * la jugada se rechaza).
 */

export function replaceAt<T>(arr: readonly T[], i: number, value: T): T[] {
  if (i < 0 || i >= arr.length) throw new Error("replaceAt: índice fuera de rango");
  const out = arr.slice();
  out[i] = value;
  return out;
}

export function updateAt<T>(arr: readonly T[], i: number, fn: (v: T) => T): T[] {
  return replaceAt(arr, i, fn(arr[i] as T));
}

export function removeAt<T>(arr: readonly T[], i: number): T[] {
  if (i < 0 || i >= arr.length) throw new Error("removeAt: índice fuera de rango");
  return arr.slice(0, i).concat(arr.slice(i + 1));
}

export function insertAt<T>(arr: readonly T[], i: number, value: T): T[] {
  return arr.slice(0, i).concat([value], arr.slice(i));
}

/** Saca la primera aparición de `value`; null si no está. */
export function without<T>(arr: readonly T[], value: T): T[] | null {
  const i = arr.indexOf(value);
  return i < 0 ? null : removeAt(arr, i);
}

/** Saca todas las de `values` (cada una una vez); null si falta alguna. */
export function withoutAll<T>(arr: readonly T[], values: readonly T[]): T[] | null {
  let out: T[] | null = arr.slice();
  for (const v of values) {
    out = without(out, v);
    if (!out) return null;
  }
  return out;
}

export function setKey<V>(obj: Readonly<Record<string, V>>, key: string, value: V): Record<string, V> {
  const out: Record<string, V> = {};
  for (const k of Object.keys(obj)) out[k] = obj[k] as V;
  out[key] = value;
  return out;
}

export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

/** Error de jugada listo para devolver desde move. */
export function reject(code: string, message: string): { ok: false; error: { code: string; message: string } } {
  return { ok: false, error: { code, message } };
}

/** Resultado aceptado listo para devolver desde move. */
export function accept<S>(state: S): { ok: true; state: S } {
  return { ok: true, state };
}
