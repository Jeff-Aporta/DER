/**
 * Saneado de datos: lo que NUNCA sale de un reporte (secretos, contraseñas, llaves) y lo que no se guarda
 * entero (textos giganticos, estructuras sin fin).
 *
 * `sanea()` deja el mismo dato pero con «***» en las claves que delatan un secreto y con los textos recortados;
 * `saneaTexto()` recorta un texto suelto. Lo usa el autorreporte de errores (el contexto que viaja a la API y
 * de ahí al agente que investiga).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */

/** Lo que sustituye a un secreto. */
export const HIDDEN = "***"
/** @deprecated Renombrado a `HIDDEN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const OCULTO = HIDDEN;
;

/** Palabras que delatan un secreto en el nombre de una clave (normalizado: sin acentos, minúsculas, con `_`). */
const SECRETAS = new Set([
  "pass",
  "password",
  "contrasena",
  "clave",
  "secret",
  "secreto",
  "token",
  "apikey",
  "key",
  "authorization",
  "auth",
  "cookie",
  "session",
  "sesion",
  "jwt",
  "bearer",
  "llave",
  "codigo",
  "code",
  "pin",
  "otp",
  "cvv",
  "cvc",
  "tarjeta",
  "card",
  "iban",
  "private",
  "privado",
  "refresh",
  "credential",
  "credencial",
  "hash",
  "salt",
  "pepper",
  "seed",
  "mnemonic",
  "frase",
  "firma",
  "signature",
]);

/** Normaliza el nombre de una clave (sin acentos, en minúsculas, con `_` entre palabras). */
export function normKey(key: string): string {
  return key.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
}
/** @deprecated Renombrado a `normKey` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normClave = normKey;


/** ¿El nombre de esta clave delata un secreto? (mira las partes: `user_password` también). */
export function esSecret(key: string): boolean {
  const n = normKey(key);
  if (!n) return false;
  if (SECRETAS.has(n)) return true;
  return n.split("_").some((p) => SECRETAS.has(p));
}
/** @deprecated Renombrado a `esSecret` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esSecreto = esSecret;


/** Sanea un valor para guardarlo o reportarlo: secretos en «***», textos recortados, profundidad limitada. */
export function sanitize(value: unknown, opts: { max?: number; prof?: number } = {}): unknown {
  const max = opts.max ?? 500;
  const profMax = opts.prof ?? 4;
  const see = (v: unknown, p: number): unknown => {
    if (v === undefined) return null;
    if (v === null) return null;
    if (typeof v === "string") return v.length > max ? `${v.slice(0, max)}…` : v;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (typeof v === "bigint") return v.toString();
    if (typeof v === "function") return "[función]";
    if (v instanceof Date) return v.toISOString();
    if (v instanceof Error) return { mensaje: v.message, stack: v.stack ?? null };
    if (p >= profMax) return "[…]";
    if (Array.isArray(v)) return v.slice(0, 50).map((x) => see(x, p + 1));
    if (typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 100)) out[k] = esSecret(k) ? HIDDEN : see(x, p + 1);
      return out;
    }
    return String(v);
  };
  return see(value, 0);
}
/** @deprecated Renombrado a `sanitize` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sanea = sanitize;


/** Recorta un texto (sin claves: aquí sólo se acota la longitud). */
export function sanitizeText(text: string, max = 500): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
/** @deprecated Renombrado a `sanitizeText` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const saneaTexto = sanitizeText;

