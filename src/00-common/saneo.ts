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
export const OCULTO = "***";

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
export function normClave(clave: string): string {
  return clave.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

/** ¿El nombre de esta clave delata un secreto? (mira las partes: `user_password` también). */
export function esSecreto(clave: string): boolean {
  const n = normClave(clave);
  if (!n) return false;
  if (SECRETAS.has(n)) return true;
  return n.split("_").some((p) => SECRETAS.has(p));
}

/** Sanea un valor para guardarlo o reportarlo: secretos en «***», textos recortados, profundidad limitada. */
export function sanea(valor: unknown, opts: { max?: number; prof?: number } = {}): unknown {
  const max = opts.max ?? 500;
  const profMax = opts.prof ?? 4;
  const ver = (v: unknown, p: number): unknown => {
    if (v === undefined) return null;
    if (v === null) return null;
    if (typeof v === "string") return v.length > max ? `${v.slice(0, max)}…` : v;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (typeof v === "bigint") return v.toString();
    if (typeof v === "function") return "[función]";
    if (v instanceof Date) return v.toISOString();
    if (v instanceof Error) return { mensaje: v.message, stack: v.stack ?? null };
    if (p >= profMax) return "[…]";
    if (Array.isArray(v)) return v.slice(0, 50).map((x) => ver(x, p + 1));
    if (typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 100)) out[k] = esSecreto(k) ? OCULTO : ver(x, p + 1);
      return out;
    }
    return String(v);
  };
  return ver(valor, 0);
}

/** Recorta un texto (sin claves: aquí sólo se acota la longitud). */
export function saneaTexto(texto: string, max = 500): string {
  return texto.length > max ? `${texto.slice(0, max)}…` : texto;
}
