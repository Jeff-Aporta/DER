/**
 * fns/index.ts (plugin de identidad) — la ENTRADA del catálogo de funciones: la LÓGICA pura (las reglas del login,
 * los claims, la cookie de sesión y las vistas que ve el front). Sin base de datos y sin HTTP: el server cablea, esta
 * función decide. (Lo que habla con la base vive en `fns/server.ts`.)
 *
 * - La cookie: `Set-Cookie` HttpOnly (SameSite=Lax, `Secure` fuera de localhost) y la lectura del token.
 * - El token: la vigencia que declara (determinista, sin mirar el reloj), los claims y su `exp`.
 * - El estado: lo que se deriva de la configuración (`setup` lo arma una vez y lo guarda).
 * - Las vistas: las sesiones del usuario y los eventos de auditoría, ya en el formato del front.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { AuditEventInfo, AuditQuery, DeviceInfo, RowUsuario, FilaEvento, RowIntento, SessionRow, IdentityConfig, IdentityState, JwtClaims, LoginReason, LoginResult, SessionInfoView } from "../schemas.ts";
import { ALG_HS384, DEVICE_UNKNOWN, PATTERN_BEARER, LAST_ACCESS_MS, VIGENCIA_JWT_DEFAULT, ZJwtClaims } from "../schemas.ts";

/** El token de la cookie de sesión (si la hay configurada y el request la trae). */
export function tokenFromCookie(req: Request, name: string | null): string | null {
  if (!name) return null;
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

/** `Set-Cookie` de la sesión (HttpOnly, SameSite=Lax, Secure fuera de localhost); `maxAge` 0 la borra. */
export function setCookie(name: string, token: string, maxAge: number, req: Request): string {
  const host = new URL(req.url).hostname;
  const secure = host !== "localhost" && host !== "127.0.0.1";
  return `${name}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

/** La vigencia (exp - iat, en segundos) que declara el token: determinista, no depende del reloj al responder. */
function vigenciaOfToken(token: string): number | null {
  const body = token.split(".")[1];
  if (!body) return null;
  try {
    const json = new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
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
export function conCookie(name: string | null, result: LoginResult, req: Request): LoginResult | Response {
  if (!name) return result;
  const maxAge = vigenciaOfToken(result.token) ?? Math.max(0, Math.ceil((new Date(result.expira).getTime() - Date.now()) / 1000));
  return Response.json(result, { status: 200, headers: { "set-cookie": setCookie(name, result.token, maxAge, req) } });
}

/** Marca de tiempo de un valor datetime del motor (Date, ISO o epoch). */
export function brandOfTiempo(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") return new Date(value).getTime();
  return 0;
}
/** @deprecated Renombrado a `brandOfTiempo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const marcaDeTiempo = brandOfTiempo;


/** ISO de un datetime del motor, o `null`. */
export function isoDe(value: unknown): string | null {
  const t = brandOfTiempo(value);
  return t > 0 ? new Date(t).toISOString() : null;
}

/** La sesión del request o 401. */
export function requireSession(state: Record<string, unknown>): SessionInfo {
  const s = state["session"] as SessionInfo | null | undefined;
  if (!s) throw new HttpError(401, "Requiere autenticación");
  return s;
}

/** `jti` de la sesión (viene en los claims del token). */
export function jtiOf(info: SessionInfo): string {
  const jti = info.claims?.["jti"];
  if (typeof jti !== "string") throw new HttpError(401, "Token sin sesión");
  return jti;
}
/** @deprecated Renombrado a `jtiOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const jtiDe = jtiOf;


/** El token del encabezado `Authorization` (o `null` si no lo hay). */
export function tokenFromHeader(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const token = PATTERN_BEARER.exec(header)?.[1];
  if (!token) throw new HttpError(401, "Token inválido: se espera `Authorization: Bearer <token>`");
  return token;
}

/** El estado derivado de la configuración (lo arma `setup` una vez y lo guarda en el plugin). */
export function stateDe(cfg: IdentityConfig): IdentityState {
  const sec = cfg.security ?? {};
  const windowSeconds = sec.windowSeconds ?? 900;
  const lockSeconds = sec.lockSeconds ?? 900;
  return { secret: cfg.secret, pepper: cfg.pepper ?? cfg.secret, alg: cfg.jwt?.alg ?? ALG_HS384, iterations: cfg.iterations ?? 100_000, expiresIn: cfg.expiresIn ?? VIGENCIA_JWT_DEFAULT, trustProxy: cfg.trustProxy ?? 0, trustedIssuers: cfg.trustedIssuers ?? [], renovable: cfg.renovable ?? true, cookie: cfg.cookie ?? null, maxAttempts: sec.maxAttempts ?? 5, windowSeconds, lockSeconds, blockNewDevice: sec.blockNewDevice ?? false, travelEnabled: sec.travel?.enabled ?? false, travelMinMinutes: sec.travel?.minMinutes ?? 5, travelBlock: sec.travel?.block ?? false, minLength: Math.max(8, sec.password?.minLength ?? 8), ventanaMs: Math.max(windowSeconds, lockSeconds) * 1000, jwksCache: new Map() };
}

/** Los claims del token de sesión: identidad y vigencia (nunca permisos: el rol se lee en cada request). */
export function claimsOf(iusuario: string, jti: string, now: number, exp: number, issuer: string | null, name: string | null): JwtClaims {
  return { sub: iusuario, jti, iat: now, exp, ...(issuer ? { iss: issuer } : {}), ...(name ? { nombre: name } : {}) };
}
/** @deprecated Renombrado a `claimsOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const claimsDe = claimsOf;


/** La respuesta del login: el token, su tipo y el usuario (lo que ve el front). */
export function resultOf(token: string, iusuario: string, name: string | null, exp: number): LoginResult {
  return { token, tipo: "Bearer", expira: new Date(exp * 1000).toISOString(), usuario: { iusuario, nombre: name } };
}
/** @deprecated Renombrado a `resultOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resultadoDe = resultOf;


/** El dispositivo de una petición que no trae ninguno (un login en proceso, sin `request`). */
export function deviceOf(): DeviceInfo { return { ...DEVICE_UNKNOWN }; }
/** @deprecated Renombrado a `deviceOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const dispositivoDe = deviceOf;


/** Los fallos recientes que cuentan para el bloqueo por fuerza bruta (los de esta IP o los de este usuario). */
export function failuresOf(intentos: readonly RowIntento[], ip: string, usuario: string | null, desde: number): RowIntento[] { return intentos.filter((x) => x.resultado === "fallo" && brandOfTiempo(x.creado) >= desde && (x.ip === ip || (usuario != null && x.iusuario === usuario))); }
/** @deprecated Renombrado a `failuresOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fallosDe = failuresOf;


/** El bloqueo activo por fuerza bruta: restante en segundos (0 = sin bloqueo). */
export function restanteOfLock(failures: readonly RowIntento[], ahora: number, maxAttempts: number, lockSeconds: number): number {
  if (failures.length < maxAttempts) return 0;
  const hasta = Math.max(...failures.map((x) => brandOfTiempo(x.creado))) + lockSeconds * 1000;
  return hasta > ahora ? Math.ceil((hasta - ahora) / 1000) : 0;
}
/** @deprecated Renombrado a `restanteOfLock` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const restanteDeBloqueo = restanteOfLock;


/** ¿Es la primera vez que este usuario entra desde este equipo? (hay sesiones previas y ninguna con esta huella). */
export function esDeviceNew(hayPrevias: boolean, hayMismaHuella: boolean): boolean {
  if (!hayPrevias) return false;
  return !hayMismaHuella;
}
/** @deprecated Renombrado a `esDeviceNew` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esDispositivoNuevo = esDeviceNew;


/** Viaje imposible básico: cambio de IP en menos de `minutos` respecto del último login correcto. */
export function esTripImpossible(lastIp: string | null, ip: string, haceMinutes: number, minMinutes: number, enabled: boolean): boolean {
  if (!enabled) return false;
  if (!lastIp || lastIp === ip) return false;
  return haceMinutes < minMinutes;
}
/** @deprecated Renombrado a `esTripImpossible` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esViajeImposible = esTripImpossible;


/** Las sesiones del usuario, ya en el formato del front (marcando la actual y sin las vencidas). */
export function viewsOfSession(rows: readonly SessionRow[], jtiActual: string, ahora: number): SessionInfoView[] {
  return rows.filter((s) => brandOfTiempo(s.expira) > ahora).map((s): SessionInfoView => ({ jti: s.jti ?? "", emitido: isoDe(s.emitido), expira: isoDe(s.expira), ultimoAcceso: isoDe(s.ultimo_acceso), ip: s.ip ?? null, userAgent: s.user_agent ?? null, dispositivo: s.dispositivo ?? null, so: s.so ?? null, navegador: s.navegador ?? null, actual: s.jti === jtiActual }));
}

/** El filtro SQL de los eventos de auditoría (por usuario, acción y rango de fechas). */
export function whereOfEvents(query: AuditQuery): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (query.iusuario) where["iusuario"] = query.iusuario;
  if (query.accion) where["accion"] = query.accion;
  const desde = query.desde ? new Date(query.desde) : null;
  const hasta = query.hasta ? new Date(query.hasta) : null;
  if (desde && !Number.isNaN(desde.getTime())) where["creado"] = { ...(where["creado"] as object ?? {}), gte: desde };
  if (hasta && !Number.isNaN(hasta.getTime())) where["creado"] = { ...(where["creado"] as object ?? {}), lte: hasta };
  return where;
}
/** @deprecated Renombrado a `whereOfEvents` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const whereDeEventos = whereOfEvents;


/** Los eventos de auditoría, ya en el formato del front. */
export function eventsOf(rows: readonly FilaEvento[]): AuditEventInfo[] {
  return rows.map((e): AuditEventInfo => ({ ievento: e.ievento ?? "", iusuario: e.iusuario ?? null, accion: e.accion ?? "", entidad: e.entidad ?? null, entidadId: e.entidad_id ?? null, ip: e.ip ?? null, userAgent: e.user_agent ?? null, dispositivo: e.dispositivo ?? null, jdata: e.jdata ?? null, creado: isoDe(e.creado) }));
}

/**
 * El motivo del fallo de login: usuario inexistente, credenciales que no cuadran o usuario inactivo (`null` si el
 * login va bien). El mensaje que ve el cliente es el mismo en los tres casos (no se filtra cuál fue).
 */
export function reasonOfLogin(u: RowUsuario | null | undefined, valido: boolean): LoginReason | null {
  if (!u) return "usuario_inexistente";
  if (!valido) return "credenciales";
  if (u.bactivo === false) return "usuario_inactivo";
  return null;
}
/** @deprecated Renombrado a `reasonOfLogin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const motivoDeLogin = reasonOfLogin;


/** El throttle del refresco del último acceso (una escritura por minuto y sesión). */
export function touchesRefresh(lastAccess: unknown, ahora: number): boolean { return ahora - brandOfTiempo(lastAccess) > LAST_ACCESS_MS; }
/** @deprecated Renombrado a `touchesRefresh` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tocaRefrescar = touchesRefresh;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `tokenFromCookie` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tokenOfCookie = tokenFromCookie
/** @deprecated Renombrado a `tokenOfCookie` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tokenDeCookie = tokenOfCookie;
;
/** @deprecated Renombrado a `requireSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sessionRequired = requireSession
/** @deprecated Renombrado a `sessionRequired` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionRequerida = sessionRequired;
;
/** @deprecated Renombrado a `tokenFromHeader` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tokenOfHeader = tokenFromHeader
/** @deprecated Renombrado a `tokenOfHeader` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tokenDeCabecera = tokenOfHeader;
;
/** @deprecated Renombrado a `viewsOfSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistasDeSesion = viewsOfSession;
/** @deprecated Renombrado a `eventsOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventosDe = eventsOf;
