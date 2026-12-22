/**
 * Catálogo (plugin `plugins`) — la IDENTIDAD de una app: el token que lleva (un JWT HS256 con `tipo: "app"`), quién
 * es y qué permisos tiene. Un usuario humano NUNCA es una app: su token no trae `tipo: "app"` y se rechaza.
 *
 * - El token de una app SIEMPRE caduca (`exp`): `verifyJwtHs256` lo exige.
 * - Cada token lleva su `jti` (un id único): es lo que permite revocar una app sin esperar a que caduque.
 * - El secreto nunca sale del servidor: el consumidor lo pone en `cfg` (o con `env:`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { randomId, signJwtHs256, verifyJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { IdentidadApp } from "../schemas.ts";

/** La cabecera con el token (`Authorization: Bearer …`). */
const BEARER = /^Bearer\s+([^\s]+)$/i;

/** El token Bearer de la petición (o `null` si no lo hay). */
export function tokenDe(req: Request): string | null {
  const cabecera = req.headers.get("authorization");
  if (!cabecera) return null;
  return BEARER.exec(cabecera)?.[1] ?? null;
}

/** La identidad de la app que trae el token (401 si el token no es de una app o no vale). */
export async function appDelToken(token: string, secreto: string): Promise<IdentidadApp> {
  if (!secreto) throw new HttpError(500, "El registro de plugins no tiene `secreto`: no puede verificar los tokens de las apps");
  const claims = await verifyJwtHs256(token, secreto);
  if (claims["tipo"] !== "app") {
    throw new HttpError(401, "El token no es de una app: los plugins privados se cargan con el token de la app");
  }
  const app = typeof claims["app"] === "string" && claims["app"] ? claims["app"] : claims.sub;
  const permisos = Array.isArray(claims["permisos"]) ? claims["permisos"].filter((p): p is string => typeof p === "string") : [];
  const jti = typeof claims["jti"] === "string" ? claims["jti"] : "";
  return { app, permisos, jti };
}

/** El token de una app (lo emite el consumidor, con su propia puerta): caduca y lleva su `jti`. */
export async function emiteTokenApp(app: string, permisos: string[], secreto: string, vida = 3600): Promise<string> {
  if (!secreto) throw new HttpError(500, "El registro de plugins no tiene `secreto`: no puede emitir tokens de apps");
  return await signJwtHs256({ sub: app, tipo: "app", app, permisos, jti: randomId(12) }, secreto, { expiresIn: vida });
}
