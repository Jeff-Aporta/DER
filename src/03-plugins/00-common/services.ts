/**
 * Singleton de servicios del consumidor. DER no ejecuta nada externo: aquí solo guarda las credenciales (con `"env:NOMBRE"`
 * resuelto) y las implementaciones que la API le vincula (almacenamiento, proveedor de LLM, agente…). Los plugins las piden por
 * nombre; el `services` propio de un plugin gana sobre el singleton.
 *
 * ```ts
 * servicios.configurar({ credenciales: { llm: { apiKey: "env:LLM_KEY" }, agente: { url: "env:AGENTE_URL", apiKey: "env:AGENTE_KEY" } } }, env);
 * servicios.vincular("almacen", miAlmacen);
 * servicios.credencial("llm")?.["apiKey"];
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { resolveEnv } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { clientIp } from "./device.ts";
import type { ConfigServices, Credential } from "./schemas.ts";

const credentials = new Map<string, Credential>();
const vinculados = new Map<string, unknown>();

/** El singleton: una sola configuración por proceso (o isolate). */
export const services = {
  /** Fija las credenciales (reemplaza las anteriores) y, si vienen, las implementaciones. Un `env:` sin definir deja el campo fuera: el servicio es opcional. */
  configurar(cfg: ConfigServices, env?: Record<string, string | undefined>): void {
    credentials.clear();
    for (const [nombre, data] of Object.entries(cfg.credenciales ?? {})) credentials.set(nombre, resolveCredential(data, env));
    for (const [nombre, impl] of Object.entries(cfg.vinculos ?? {})) vinculados.set(nombre, impl);
  },
  /** Datos de una credencial, o `null` si no está configurada. */
  credencial(name: string): Credential | null { return credentials.get(name) ?? null; },
  /** Vincula la implementación de un servicio (la escribe el consumidor). */
  vincular(name: string, impl: unknown): void { vinculados.set(name, impl); },
  /** Implementación vinculada, o `null`. */
  servicio<T>(name: string): T | null { return (vinculados.get(name) as T | undefined) ?? null; },
  /** Vacía el singleton (tests). */
  limpiar(): void {
    credentials.clear();
    vinculados.clear();
  },
}
/** @deprecated Renombrado a `services` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const servicios = services;
;

/** Resuelve cada `env:`; el que no existe queda fuera en vez de tumbar el arranque. */
function resolveCredential(data: Credential, env?: Record<string, string | undefined>): Credential {
  const out: Credential = {};
  for (const [k, v] of Object.entries(data)) {
    try {
      out[k] = resolveEnv(v, env);
    } catch {
      continue;
    }
  }
  return out;
}

/** Servicio de un plugin: su `services` propio y, si no, el del singleton. */
export function serviceOf<T>(plugin: ServerPlugin, name: string): T | null {
  return (plugin.services?.[name] as T | undefined) ?? services.servicio<T>(name);
}
/** @deprecated Renombrado a `serviceOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const servicioDe = serviceOf;


/** IP real del request: la que diga el servicio `ipDe` del consumidor (cada host sabe qué cabecera es confiable); si no, `clientIp`. `null` si no se conoce. */
export function ipReal(plugin: ServerPlugin, req: Request | undefined): string | null {
  if (!req) return null;
  const ipOf = serviceOf<(r: Request) => string | null>(plugin, "ipDe");
  if (ipOf) return ipOf(req);
  const ip = clientIp(req);
  return ip === "desconocido" ? null : ip;
}
