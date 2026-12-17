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
import type { McpClave, McpConfig } from "../schemas.ts";
import { MCP_CABECERA_AUTOR, MCP_CABECERA_CLAVE, MCP_ESQUEMA_BEARER, MCP_NOMBRE_CLAVE } from "../schemas.ts";

/** Compara dos cadenas sin filtrar el tiempo (la clave de la credencial). */
function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

/** La clave de maquina que trae la peticion (si es una de las declaradas en `cfg.claves`). */
function claveDe(req: Request, cfg: McpConfig): McpClave | null {
  const claves = cfg.claves ?? {};
  const cabecera = req.headers.get(MCP_CABECERA_AUTOR) ?? "";
  const bearer = MCP_ESQUEMA_BEARER.exec(cabecera)?.[1] ?? "";
  const candidata = bearer || (req.headers.get(MCP_CABECERA_CLAVE) ?? "");
  if (!candidata) return null;
  for (const [clave, datos] of Object.entries(claves)) {
    if (!igual(clave, candidata)) continue;
    return {
      nombre: datos.nombre ?? MCP_NOMBRE_CLAVE,
      ...(datos.rol ? { rol: datos.rol } : {}),
      ...(datos.iapp ? { iapp: datos.iapp } : {}),
      ...(datos.acciones ? { acciones: datos.acciones } : {}),
    };
  }
  return null;
}

/** La sesion que representa una clave de maquina (con su rol y sus acciones). */
function sesionDeClave(clave: McpClave): SessionInfo {
  const id = `clave:${clave.nombre ?? MCP_NOMBRE_CLAVE}`;
  const claims: Record<string, unknown> = { sub: id };
  if (clave.iapp) claims["iapp"] = clave.iapp;
  if (clave.acciones) claims["acciones"] = clave.acciones;
  return { id, claims, ...(clave.rol ? { role: clave.rol } : {}) };
}

/**
 * La sesion de la peticion: la clave de maquina si la hay; si no, la sesion que extrajo el router; si hay cabecera
 * de autorizacion pero no sesion, el token no vale (el router dejo pasar el error por ser una ruta publica).
 */
export async function sessionOf(req: Request, ctx: ServerCtx, cfg: McpConfig): Promise<SessionInfo | null> {
  const clave = claveDe(req, cfg);
  if (clave) return sesionDeClave(clave);
  const sesion = ctx.session ?? (ctx.state?.["session"] as SessionInfo | null | undefined) ?? null;
  if (sesion) return sesion;
  if (req.headers.get(MCP_CABECERA_AUTOR) && registry.secured) {
    const extract = registry.security.extract;
    if (extract) return await extract(req);
  }
  return null;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `sessionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionDe = sessionOf;
