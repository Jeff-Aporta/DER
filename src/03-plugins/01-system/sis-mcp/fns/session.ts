/**
 * La SESION de una peticion MCP: la clave de maquina (`cfg.claves`) si la hay; si no, la sesion que extrajo el
 * router; si hay cabecera de autorizacion pero no sesion, el token no vale (el router dejo pasar el error por ser
 * una ruta publica).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { ServerCtx } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { McpKey, McpConfig } from "../schemas.ts";
import { MCP_HEADER_AUTHOR, MCP_HEADER_KEY, MCP_SCHEMA_BEARER, MCP_NAME_KEY } from "../schemas.ts";

/** Compara dos cadenas sin filtrar el tiempo (la clave de la credencial). */
function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

/** La clave de maquina que trae la peticion (si es una de las declaradas en `cfg.claves`). */
function keyOf(req: Request, cfg: McpConfig): McpKey | null {
  const keys = cfg.claves ?? {};
  const header = req.headers.get(MCP_HEADER_AUTHOR) ?? "";
  const bearer = MCP_SCHEMA_BEARER.exec(header)?.[1] ?? "";
  const candidata = bearer || (req.headers.get(MCP_HEADER_KEY) ?? "");
  if (!candidata) return null;
  for (const [key, data] of Object.entries(keys)) {
    if (!igual(key, candidata)) continue;
    return {
      nombre: data.nombre ?? MCP_NAME_KEY,
      ...(data.rol ? { rol: data.rol } : {}),
      ...(data.iapp ? { iapp: data.iapp } : {}),
      ...(data.acciones ? { acciones: data.acciones } : {}),
    };
  }
  return null;
}

/** La sesion que representa una clave de maquina (con su rol y sus acciones). */
function sessionOfKey(key: McpKey): SessionInfo {
  const id = `clave:${key.nombre ?? MCP_NAME_KEY}`;
  const claims: Record<string, unknown> = { sub: id };
  if (key.iapp) claims["iapp"] = key.iapp;
  if (key.acciones) claims["acciones"] = key.acciones;
  return { id, claims, ...(key.rol ? { role: key.rol } : {}) };
}

/**
 * La sesion de la peticion: la clave de maquina si la hay; si no, la sesion que extrajo el router; si hay cabecera
 * de autorizacion pero no sesion, el token no vale (el router dejo pasar el error por ser una ruta publica).
 */
export async function sessionOf(req: Request, ctx: ServerCtx, cfg: McpConfig): Promise<SessionInfo | null> {
  const key = keyOf(req, cfg);
  if (key) return sessionOfKey(key);
  const session = ctx.session ?? (ctx.state?.["session"] as SessionInfo | null | undefined) ?? null;
  if (session) return session;
  if (req.headers.get(MCP_HEADER_AUTHOR) && registry.secured) {
    const extract = registry.security.extract;
    if (extract) return await extract(req);
  }
  return null;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `sessionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionDe = sessionOf;
