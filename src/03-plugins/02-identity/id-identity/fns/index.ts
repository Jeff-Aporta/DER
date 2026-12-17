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
import type { AuditEventInfo, AuditQuery, DeviceInfo, FilaUsuario, FilaEvento, FilaIntento, SessionRow, IdentityConfig, IdentityState, JwtClaims, LoginReason, LoginResult, SessionInfoView } from "../schemas.ts";
import { ALG_HS384, DISPOSITIVO_DESCONOCIDO, PATRON_BEARER, ULTIMO_ACCESO_MS, VIGENCIA_JWT_DEFECTO, ZJwtClaims } from "../schemas.ts";

/** El token de la cookie de sesión (si la hay configurada y el request la trae). */
export function tokenFromCookie(req: Request, nombre: string | null): string | null {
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

/** Marca de tiempo de un valor datetime del motor (Date, ISO o epoch). */
export function marcaDeTiempo(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") return new Date(value).getTime();
  return 0;
}

/** ISO de un datetime del motor, o `null`. */
export function isoDe(value: unknown): string | null {
  const t = marcaDeTiempo(value);
  return t > 0 ? new Date(t).toISOString() : null;
}

/** La sesión del request o 401. */
export function requireSession(estado: Record<string, unknown>): SessionInfo {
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

/** El token del encabezado `Authorization` (o `null` si no lo hay). */
export function tokenFromHeader(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const token = PATRON_BEARER.exec(header)?.[1];
  if (!token) throw new HttpError(401, "Token inválido: se espera `Authorization: Bearer <token>`");
  return token;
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
export function dispositivoDe(): DeviceInfo { return { ...DISPOSITIVO_DESCONOCIDO }; }

/** Los fallos recientes que cuentan para el bloqueo por fuerza bruta (los de esta IP o los de este usuario). */
export function fallosDe(intentos: readonly FilaIntento[], ip: string, usuario: string | null, desde: number): FilaIntento[] { return intentos.filter((x) => x.resultado === "fallo" && marcaDeTiempo(x.creado) >= desde && (x.ip === ip || (usuario != null && x.iusuario === usuario))); }

/** El bloqueo activo por fuerza bruta: restante en segundos (0 = sin bloqueo). */
export function restanteDeBloqueo(fallos: readonly FilaIntento[], ahora: number, maxAttempts: number, lockSeconds: number): number {
  if (fallos.length < maxAttempts) return 0;
  const hasta = Math.max(...fallos.map((x) => marcaDeTiempo(x.creado))) + lockSeconds * 1000;
  return hasta > ahora ? Math.ceil((hasta - ahora) / 1000) : 0;
}

/** ¿Es la primera vez que este usuario entra desde este equipo? (hay sesiones previas y ninguna con esta huella). */
export function esDispositivoNuevo(hayPrevias: boolean, hayMismaHuella: boolean): boolean {
  if (!hayPrevias) return false;
  return !hayMismaHuella;
}

/** Viaje imposible básico: cambio de IP en menos de `minutos` respecto del último login correcto. */
export function esViajeImposible(ultimoIp: string | null, ip: string, haceMinutos: number, minMinutes: number, enabled: boolean): boolean {
  if (!enabled) return false;
  if (!ultimoIp || ultimoIp === ip) return false;
  return haceMinutos < minMinutes;
}

/** Las sesiones del usuario, ya en el formato del front (marcando la actual y sin las vencidas). */
export function viewsOfSession(filas: readonly SessionRow[], jtiActual: string, ahora: number): SessionInfoView[] {
  return filas.filter((s) => marcaDeTiempo(s.expira) > ahora).map((s): SessionInfoView => ({ jti: s.jti ?? "", emitido: isoDe(s.emitido), expira: isoDe(s.expira), ultimoAcceso: isoDe(s.ultimo_acceso), ip: s.ip ?? null, userAgent: s.user_agent ?? null, dispositivo: s.dispositivo ?? null, so: s.so ?? null, navegador: s.navegador ?? null, actual: s.jti === jtiActual }));
}

/** El filtro SQL de los eventos de auditoría (por usuario, acción y rango de fechas). */
export function whereDeEventos(query: AuditQuery): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (query.iusuario) where["iusuario"] = query.iusuario;
  if (query.accion) where["accion"] = query.accion;
  const desde = query.desde ? new Date(query.desde) : null;
  const hasta = query.hasta ? new Date(query.hasta) : null;
  if (desde && !Number.isNaN(desde.getTime())) where["creado"] = { ...(where["creado"] as object ?? {}), gte: desde };
  if (hasta && !Number.isNaN(hasta.getTime())) where["creado"] = { ...(where["creado"] as object ?? {}), lte: hasta };
  return where;
}

/** Los eventos de auditoría, ya en el formato del front. */
export function eventsOf(filas: readonly FilaEvento[]): AuditEventInfo[] {
  return filas.map((e): AuditEventInfo => ({ ievento: e.ievento ?? "", iusuario: e.iusuario ?? null, accion: e.accion ?? "", entidad: e.entidad ?? null, entidadId: e.entidad_id ?? null, ip: e.ip ?? null, userAgent: e.user_agent ?? null, dispositivo: e.dispositivo ?? null, jdata: e.jdata ?? null, creado: isoDe(e.creado) }));
}

/**
 * El motivo del fallo de login: usuario inexistente, credenciales que no cuadran o usuario inactivo (`null` si el
 * login va bien). El mensaje que ve el cliente es el mismo en los tres casos (no se filtra cuál fue).
 */
export function motivoDeLogin(u: FilaUsuario | null | undefined, valido: boolean): LoginReason | null {
  if (!u) return "usuario_inexistente";
  if (!valido) return "credenciales";
  if (u.bactivo === false) return "usuario_inactivo";
  return null;
}

/** El throttle del refresco del último acceso (una escritura por minuto y sesión). */
export function tocaRefrescar(ultimoAcceso: unknown, ahora: number): boolean { return ahora - marcaDeTiempo(ultimoAcceso) > ULTIMO_ACCESO_MS; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `tokenFromCookie` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tokenDeCookie = tokenFromCookie;
/** @deprecated Renombrado a `requireSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionRequerida = requireSession;
/** @deprecated Renombrado a `tokenFromHeader` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tokenDeCabecera = tokenFromHeader;
/** @deprecated Renombrado a `viewsOfSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistasDeSesion = viewsOfSession;
/** @deprecated Renombrado a `eventsOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const eventosDe = eventsOf;
