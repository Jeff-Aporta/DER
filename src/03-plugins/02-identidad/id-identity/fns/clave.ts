/**
 * fns/clave.ts (plugin de identidad) — las REGLAS puras de la clave corta y del apodo: qué clave se acepta, cuánto se
 * espera tras cada fallo y cómo se escribe un apodo. Sin base de datos y sin reloj propio.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import type { Freno } from "../schemas.ts";
import { LARGO_CLAVE_CORTA } from "../schemas.ts";

/** Claves que todo el mundo prueba primero (además de las iguales y las seguidas). */
const COMUNES: ReadonlySet<string> = new Set(["1212", "1313", "2020", "1122", "1010", "2580", "0852", "6969", "1004", "2000", "2001", "1999", "1990", "2024", "2025", "2026", "2027", "QWER", "ASDF", "ZXCV", "AMOR", "HOLA", "CASA", "LOVE", "PASS", "CLAV", "ROOT", "USER", "ABC1", "ABC2", "A123", "123A", "AB12", "12AB", "A1B2", "1A2B"]);

/** La clave como se compara: sin distinguir mayúsculas. */
export function claveNormal(clave: string): string { return clave.trim().toUpperCase(); }

/** ¿Todos los caracteres van seguidos en el mismo sentido? (`1234`, `DCBA`). */
function seguidas(clave: string): boolean {
  const pasos = new Set([...clave].slice(1).map((c, i) => c.charCodeAt(0) - clave.charCodeAt(i)));
  return pasos.size === 1 && (pasos.has(1) || pasos.has(-1));
}

/** Por qué no se acepta esta clave corta (`null` = se acepta). */
export function reparoDeClave(clave: string, telefonos: readonly string[], comunes: readonly string[]): string | null {
  const c = claveNormal(clave);
  if (c.length !== LARGO_CLAVE_CORTA || !/^[A-Z0-9]+$/.test(c)) return `La clave son ${LARGO_CLAVE_CORTA} letras o cifras`;
  if (new Set(c).size === 1) return "La clave no puede repetir el mismo carácter";
  if (seguidas(c)) return "La clave no puede ir seguida, como 1234";
  if (telefonos.some((t) => t.replace(/\D/g, "").endsWith(c))) return "La clave no puede ser el final de tu teléfono";
  if (COMUNES.has(c) || comunes.some((x) => claveNormal(x) === c)) return "Esa clave es muy común, elige otra";
  return null;
}

/** El freno de una cuenta tras un intento más: suma uno y, si toca, pone la espera. Después de la última se cierra. */
export function trasIntento(previo: Freno | null, esperas: readonly number[], ahora: number): Omit<Freno, "version"> {
  const cuenta = (previo?.cuenta ?? 0) + 1;
  const espera = esperas[cuenta - 1] ?? 0;
  return { cuenta, desde: previo?.desde ?? ahora, hasta: Math.max(previo?.hasta ?? 0, espera > 0 ? ahora + espera * 1000 : 0) };
}

/** ¿Este número de fallos cierra la clave? */
export function estaCerrada(cuenta: number, esperas: readonly number[]): boolean { return cuenta > esperas.length; }

/** El contador de una ventana tras un intento más: vencida la ventana, empieza de nuevo. */
export function trasVentana(previo: Freno | null, ventanaMs: number, ahora: number): Omit<Freno, "version"> {
  const viva = previo !== null && ahora - previo.desde < ventanaMs;
  return { cuenta: viva ? previo.cuenta + 1 : 1, desde: viva ? previo.desde : ahora, hasta: 0 };
}

/** El apodo como se guarda (sin mayúsculas) o `null` si no vale: de 3 a 40 letras, cifras, punto, guion o guion bajo. */
export function apodoNormal(apodo: string): string | null {
  const a = apodo.normalize("NFC").trim().toLowerCase();
  return /^[\p{Ll}\p{Lo}0-9][\p{Ll}\p{Lo}0-9._-]{2,39}$/u.test(a) ? a : null;
}
