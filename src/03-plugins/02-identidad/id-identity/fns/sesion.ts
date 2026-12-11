/**
 * fns/sesion.ts (plugin de identidad) — la SESIÓN: el estado derivado de la configuración (`setup` lo arma una vez y lo
 * guarda), los claims del token, la respuesta del login, el dispositivo y la sesión del request (o 401). Sin base ni
 * red: el server cablea, aquí se decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { DeviceInfo, IdentityConfig, IdentityState, JwtClaims, LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";
import { ALG_HS384, DISPOSITIVO_DESCONOCIDO, VIGENCIA_JWT_DEFECTO } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";

/** La sesión del request o 401. */
export function sesionRequerida(estado: Record<string, unknown>): SessionInfo {
  const s = estado["session"] as SessionInfo | null | undefined;
  if (!s) throw new HttpError(401, "Requiere autenticación");
  return s;
}

/** `jti` de la sesión (viene en los claims del token). */
export function jtiDe(info: SessionInfo): string {
  const jti = info.claims?.["jti"];
  if (typeof jti !== "string") throw new HttpError(401, "Token sin sesión");
  return jti;
}

/** El estado derivado de la configuración (lo arma `setup` una vez y lo guarda en el plugin). */
export function stateDe(cfg: IdentityConfig): IdentityState {
  const sec = cfg.security ?? {};
  const windowSeconds = sec.windowSeconds ?? 900;
  const lockSeconds = sec.lockSeconds ?? 900;
  return { secret: cfg.secret, pepper: cfg.pepper ?? cfg.secret, alg: cfg.jwt?.alg ?? ALG_HS384, iterations: cfg.iterations ?? 100_000, expiresIn: cfg.expiresIn ?? VIGENCIA_JWT_DEFECTO, trustProxy: cfg.trustProxy ?? 0, trustedIssuers: cfg.trustedIssuers ?? [], renovable: cfg.renovable ?? true, cookie: cfg.cookie ?? null, maxAttempts: sec.maxAttempts ?? 5, windowSeconds, lockSeconds, blockNewDevice: sec.blockNewDevice ?? false, travelEnabled: sec.travel?.enabled ?? false, travelMinMinutes: sec.travel?.minMinutes ?? 5, travelBlock: sec.travel?.block ?? false, minLength: Math.max(8, sec.password?.minLength ?? 8), ventanaMs: Math.max(windowSeconds, lockSeconds) * 1000, jwksCache: new Map() };
}

/** Los claims del token de sesión: identidad y vigencia (nunca permisos: el rol se lee en cada request). */
export function claimsDe(iusuario: string, jti: string, now: number, exp: number, issuer: string | null, nombre: string | null): JwtClaims {
  return { sub: iusuario, jti, iat: now, exp, ...(issuer ? { iss: issuer } : {}), ...(nombre ? { nombre } : {}) };
}

/** La respuesta del login: el token, su tipo y el usuario (lo que ve el front). */
export function resultadoDe(token: string, iusuario: string, nombre: string | null, exp: number): LoginResult {
  return { token, tipo: "Bearer", expira: new Date(exp * 1000).toISOString(), usuario: { iusuario, nombre } };
}

/** El dispositivo de una petición que no trae ninguno (un login en proceso, sin `request`). */
export function dispositivoDe(): DeviceInfo {
  return { ...DISPOSITIVO_DESCONOCIDO };
}
