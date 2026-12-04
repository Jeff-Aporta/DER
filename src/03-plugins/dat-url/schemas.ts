/**
 * Tipos y Zod del plugin `url`: el acortador de URLs.
 *
 * Una tabla de URLs cortas con un CÓDIGO público (base 62) y su destino. Sirve para los links de pago (y de lo que
 * quiera la app): el enlace público es `sitio.com#u-<tipo>-<codigo>` (el TIPO va de prefijo) y el servidor lo resuelve
 * en `GET url/{codigo}`.
 *
 * Un enlace puede ser de UN SOLO USO (la primera vez que se abre lo consume: la segunda da 410) y puede caducar
 * (`expira` o `ttlMinutos`): es lo que sirve para un acceso de un solo uso (un login por WhatsApp, por ejemplo).
 *
 * NOTA DEL AUTOR: se pidió «base 36 case sensitive», pero base 36 NO distingue mayúsculas (`a` y `A` son el mismo
 * digito). Por eso el código usa BASE 62 (`0-9a-zA-Z`), que sí es sensible a mayúsculas.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/url.md
 */
import { z } from "zod";

/** Los dígitos de la base 62 (sensible a mayúsculas: `a` no es `A`). */
export const DIGITOS_BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Los estados de un enlace corto (`usado`: el de un solo uso, ya consumido). */
export const ESTADOS_URL = ["activo", "anulado", "usado"] as const;

/** Estado de un enlace corto. */
export type EstadoUrl = (typeof ESTADOS_URL)[number];

/** Una URL corta: el código público y su destino. */
export type UrlCorta = { codigo: string; destino: string; tipo: string; iempresa: string | null; origin: string | null; idorigin: string | null; estado: EstadoUrl; expira: string | null; visitas: number; unSoloUso: boolean; fhcre: string | null };

/** Lo que devuelve la creación de un enlace corto. */
export type UrlCreada = { codigo: string; url: string; destino: string; tipo: string; estado: EstadoUrl; expira: string | null; unSoloUso: boolean };

/** Configuración del plugin: el dominio público con el que se arman los enlaces y el largo mínimo del código. */
export type ConfigUrl = { basePublica?: string | undefined; largoMinimo?: number | undefined };

/** Zod de la configuración del plugin. */
export const ZUrlConfig = z.strictObject({ basePublica: z.string().trim().max(300).optional(), largoMinimo: z.number().int().min(1).max(16).default(6) });

/** Zod del alta de un enlace corto. */
export const ZCrearUrl = z.strictObject({ destino: z.string().trim().min(1).max(2000), tipo: z.string().trim().min(1).max(40).default("pago"), iempresa: z.string().trim().max(40).nullish(), origin: z.string().trim().max(80).nullish(), idorigin: z.string().trim().max(120).nullish(), expira: z.string().trim().max(40).nullish(), unSoloUso: z.boolean().default(false), ttlMinutos: z.number().int().min(1).max(10080).optional() });

/** Zod de la anulación en bloque: todos los del origen menos el que se conserva. */
export const ZAnularVarios = z.strictObject({ origin: z.string().trim().min(1).max(80), idorigin: z.string().trim().min(1).max(120), conservar: z.string().trim().min(1).max(24).nullish(), iempresa: z.string().trim().max(40).nullish() });

/** Zod de los filtros del listado. */
export const ZListarUrl = z.strictObject({ origin: z.string().trim().max(80).optional(), idorigin: z.string().trim().max(120).optional(), iempresa: z.string().trim().max(40).optional(), tipo: z.string().trim().max(40).optional(), limite: z.number().int().min(1).max(500).optional() });

/**
 * Codifica un número en base 62 (sensible a mayúsculas). `0` → `0`, `61` → `z`, `62` → `A`.
 */
export function aBase62(n: number): string {
  let x = Math.max(0, Math.floor(n));
  if (x === 0) return DIGITOS_BASE62[0]!;
  let salida = "";
  while (x > 0) {
    salida = DIGITOS_BASE62[x % 62]! + salida;
    x = Math.floor(x / 62);
  }
  return salida;
}

/**
 * Decodifica un código en base 62. `null` si el código tiene un dígito que no es de la base.
 */
export function deBase62(codigo: string): number | null {
  if (!codigo) return null;
  let x = 0;
  for (const ch of codigo) {
    const i = DIGITOS_BASE62.indexOf(ch);
    if (i < 0) return null;
    x = x * 62 + i;
  }
  return x;
}

/** El código público de un id, con el largo mínimo pedido (relleno de ceros a la izquierda). */
export function codigoDe(id: number, largoMinimo = 6): string {
  return aBase62(id).padStart(largoMinimo, "0");
}

/**
 * El fragmento público del enlace: `u-<tipo>-<codigo>` (el tipo es el PREFIJO; sin tipo, `u-<codigo>`).
 */
export function fragmentoUrl(codigo: string, tipo?: string | null): string {
  const t = (tipo ?? "").trim();
  return t ? `u-${t}-${codigo}` : `u-${codigo}`;
}

/**
 * Separa un fragmento (`u-<tipo>-<codigo>` o `u-<codigo>`): devuelve el tipo (null si no lo hay) y el código.
 * El código nunca lleva guiones (es base 62), así que el último guion separa el tipo del código.
 */
export function separaFragmento(fragmento: string): { tipo: string | null; codigo: string } {
  const limpio = (fragmento ?? "").trim().replace(/^#/, "").replace(/^u-/, "");
  const corte = limpio.lastIndexOf("-");
  if (corte <= 0) return { tipo: null, codigo: limpio };
  return { tipo: limpio.slice(0, corte), codigo: limpio.slice(corte + 1) };
}
