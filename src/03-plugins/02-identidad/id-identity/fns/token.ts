/**
 * fns/token.ts (plugin de identidad) — el TOKEN y la COOKIE de sesión: la lectura del token (cabecera o cookie), el
 * `Set-Cookie` HttpOnly (SameSite=Lax, `Secure` fuera de localhost) y la respuesta del login con la cookie. Sin base ni
 * red: el server cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";
import { PATRON_BEARER, ZJwtClaims } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";

/** El token de la cookie de sesión (si la hay configurada y el request la trae). */
export function tokenDeCookie(req: Request, nombre: string | null): string | null {
  if (!nombre) return null;
  for (const parte of (req.headers.get("cookie") ?? "").split(";")) {
    const [clave, ...valor] = parte.trim().split("=");
    if (clave === nombre) return decodeURIComponent(valor.join("="));
  }
  return null;
}

/** `Set-Cookie` de la sesión (HttpOnly, SameSite=Lax, Secure fuera de localhost); `maxAge` 0 la borra. */
export function setCookie(nombre: string, token: string, maxAge: number, req: Request): string {
  const host = new URL(req.url).hostname;
  const segura = host !== "localhost" && host !== "127.0.0.1";
  return `${nombre}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${segura ? "; Secure" : ""}`;
}

/** La vigencia (exp - iat, en segundos) que declara el token: determinista, no depende del reloj al responder. */
function vigenciaDelToken(token: string): number | null {
  const cuerpo = token.split(".")[1];
  if (!cuerpo) return null;
  try {
    const json = new TextDecoder().decode(Uint8Array.from(atob(cuerpo.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
    const r = ZJwtClaims.safeParse(JSON.parse(json));
    return r.success ? Math.max(0, r.data.exp - r.data.iat) : null;
  } catch {
    return null;
  }
}

/**
 * El resultado de login/renovar: JSON, y con cookie además la cookie de sesión (para las vistas que se abren en
 * el navegador).
 */
export function conCookie(nombre: string | null, result: LoginResult, req: Request): LoginResult | Response {
  if (!nombre) return result;
  const maxAge = vigenciaDelToken(result.token) ?? Math.max(0, Math.ceil((new Date(result.expira).getTime() - Date.now()) / 1000));
  return Response.json(result, { status: 200, headers: { "set-cookie": setCookie(nombre, result.token, maxAge, req) } });
}

/** El token del encabezado `Authorization` (o `null` si no lo hay). */
export function tokenDeCabecera(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const token = PATRON_BEARER.exec(header)?.[1];
  if (!token) throw new HttpError(401, "Token inválido: se espera `Authorization: Bearer <token>`");
  return token;
}
