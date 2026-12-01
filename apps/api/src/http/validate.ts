// Validation stricte des entrées (en attendant Zod, même principe) : type, longueur, champs inconnus refusés.
import { AppError } from '../app/ports.ts';

export type Schema<T> = (x: unknown, path: string) => T;
const bad = (path: string): never => { throw new AppError(`invalid_${path.replace(/^body\./, '')}`); };

export const v = {
  str: (min: number, max: number): Schema<string> => (x, p) => typeof x === 'string' && x.length >= min && x.length <= max ? x : bad(p),
  digits: (n: number): Schema<string> => (x, p) => typeof x === 'string' && new RegExp(`^\\d{${n}}$`).test(x) ? x : bad(p),
  token: (min: number, max: number): Schema<string> => (x, p) => typeof x === 'string' && x.length >= min && x.length <= max && /^[A-Za-z0-9_-]+$/.test(x) ? x : bad(p),
  int: (min: number, max: number): Schema<number> => (x, p) => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max ? x : bad(p),
  hex: (n: number): Schema<string> => (x, p) => typeof x === 'string' && new RegExp(`^[0-9a-f]{${n}}$`).test(x) ? x : bad(p),
  bool: (): Schema<boolean> => (x, p) => typeof x === 'boolean' ? x : bad(p),
  date: (): Schema<string> => (x, p) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : bad(p),
  oneOf: <const T extends readonly string[]>(vals: T): Schema<T[number]> => (x, p) => typeof x === 'string' && vals.includes(x) ? x as T[number] : bad(p),
  opt: <T>(s: Schema<T>): Schema<T | undefined> => (x, p) => x === undefined || x === null ? undefined : s(x, p),
  obj: <S extends Record<string, Schema<unknown>>>(shape: S): Schema<{ [K in keyof S]: ReturnType<S[K]> }> => (x, p) => {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) return bad(p);
    for (const k of Object.keys(x)) if (!(k in shape)) bad(`${p}.${k}`);
    const out: Record<string, unknown> = {};
    for (const [k, s] of Object.entries(shape)) { const val = s((x as Record<string, unknown>)[k], `${p}.${k}`); if (val !== undefined) out[k] = val; }
    return out as { [K in keyof S]: ReturnType<S[K]> };
  },
};
