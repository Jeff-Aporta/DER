/**
 * fns/servidor.ts (plugin de identidad) — el PUENTE con el server: el estado y la configuración del plugin armado, el
 * hash de la contraseña, las llaves ES256, la firma y la verificación del token y la auditoría del login (intentos,
 * eventos, bloqueo por fuerza bruta, dispositivo nuevo y viaje imposible). El `server.ts` sólo cablea: llama a aquí.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { b64urlDecode, generateEs256KeyPair, hashPassword, importEs256PrivateKey, importEs256PublicKey, randomId, signJwt, signJwtEs256, verifyJwt, verifyJwtEs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { DeviceInfo, FilaIntento, FilaUsuario, IdentityConfig, IdentityState, JwtClaims, LoginResult } from "../schemas.ts";
import { ALG_ES256, RESULTADO_OK, TTL_JWKS_MS } from "../schemas.ts";
import { claimsDe, esDispositivoNuevo, esViajeImposible, fallosDe, marcaDeTiempo, restanteDeBloqueo } from "./index.ts";

/** Estado derivado de la configuración (lo arma `setup`). */
export function state(p: ServerPlugin): IdentityState { return p.state as IdentityState; }

/** Configuración validada del plugin. */
export function cfg(p: ServerPlugin): IdentityConfig { return p.cfg as IdentityConfig; }

/**
 * Abre una sesión: la fila en `id_sesiones` y el JWT con el MISMO algoritmo, emisor y vida que el login normal
 * (la usa también el OTP: entrar por WhatsApp o con contraseña da exactamente la misma sesión).
 */
export async function openSession(p: ServerPlugin, iusuario: string, dev: DeviceInfo, via: string, extra?: Record<string, unknown>, app?: string): Promise<LoginResult> {
  const st = state(p);
  const [u] = await p.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre"], where: { iusuario } });
  const name = typeof u?.nombre === "string" ? u.nombre : null;
  const now = Math.floor(Date.now() / 1000);
  const exp = now + st.expiresIn;
  const jti = randomId();
  await p.controllers["sesiones"]!.post({ jti, iusuario, emitido: new Date(now * 1000), expira: new Date(exp * 1000), ip: dev.ip, user_agent: dev.userAgent, dispositivo: dev.dispositivo, so: dev.so, navegador: dev.navegador, huella: dev.huella, ultimo_acceso: new Date(), iapp: app ?? null });
  const issuer = cfg(p).issuer;
  const token = await firmar(p, claimsDe(iusuario, jti, now, exp, issuer ?? null, name));
  await registrarEvento(p, "login", dev, { iusuario, jdata: { jti, via, ...(extra ?? {}) } });
  return { token, tipo: "Bearer", expira: new Date(exp * 1000).toISOString(), usuario: { iusuario, nombre: name } };
}

/** El usuario activo cuyo teléfono (E.164) es el dado (`null` si no hay ninguno). */
export async function userByPhone(p: ServerPlugin, telefono: string, campo: string): Promise<FilaUsuario | null> {
  const [u] = await p.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre", "bactivo"], where: { [campo]: telefono } });
  if (!u) return null;
  if (u.bactivo === false) return null;
  return u as FilaUsuario;
}

/** El cuerpo JSON de la respuesta del canal (si no es JSON, un objeto vacío). */
async function bodyCanal(res: Response): Promise<Record<string, unknown>> {
  try {
    const text = await res.text();
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** El motivo que da el canal (o el texto propio cuando no lo da). */
function motivoCanal(data: Record<string, unknown>, porDefecto: string): string {
  for (const key of ["motivo", "error"]) {
    const v = data[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return porDefecto;
}

/**
 * Pide al CANAL que emita y mande el código (el canal es el emisor: `POST <canal>/otp` con `para`, `proposito` y
 * `phoneId`). Devuelve hasta cuándo vive. Si NO se envió (402/409/429 o lo que sea), lanza con el motivo: nunca se
 * promete un código que no salió.
 */
export async function pedirCodigo(p: ServerPlugin, telefono: string, proposito: string): Promise<{ expira_en: string | null }> {
  const otp = cfg(p).otp;
  if (!otp) throw new HttpError(404, "El acceso por código no está configurado");
  const url = `${otp.canal.replace(/\/+$/, "")}/otp`;
  const body: Record<string, unknown> = { para: telefono, proposito };
  if (otp.phoneId) body["phoneId"] = otp.phoneId;
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-admin-token": otp.adminToken ?? "" }, body: JSON.stringify(body) });
  } catch {
    throw new HttpError(502, "No se pudo hablar con el canal del código: no se envió ningún código.");
  }
  const data = await bodyCanal(res);
  if (res.status === 200 && data["ok"] === true) return { expira_en: typeof data["expira_en"] === "string" ? data["expira_en"] : null };
  if (res.status === 402) throw new HttpError(402, `No se envió el código: ${motivoCanal(data, "el envío por WhatsApp tendría costo y no está autorizado.")}`);
  if (res.status === 409) throw new HttpError(409, `No se envió el código: ${motivoCanal(data, "no hay ventana de 24 horas con el bot.")}`);
  if (res.status === 429) throw new HttpError(429, `No se envió el código: ${motivoCanal(data, "se han pedido demasiados códigos.")}`);
  throw new HttpError(502, `El canal del código no pudo enviarlo: ${motivoCanal(data, "no se envió nada.")}`);
}

/** Verifica el código con el CANAL (el que lo generó es el que lo conoce): `{ ok, motivo }`. */
export async function verificarCodigo(p: ServerPlugin, telefono: string, codigo: string, proposito: string): Promise<{ ok: boolean; motivo: string }> {
  const otp = cfg(p).otp;
  if (!otp) throw new HttpError(404, "El acceso por código no está configurado");
  const url = `${otp.canal.replace(/\/+$/, "")}/otp/verificar`;
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-admin-token": otp.adminToken ?? "" }, body: JSON.stringify({ para: telefono, codigo, proposito }) });
  } catch {
    throw new HttpError(502, "No se pudo hablar con el canal del código para verificarlo.");
  }
  const data = await bodyCanal(res);
  if (res.status === 200 && data["ok"] === true) return { ok: true, motivo: "" };
  if (res.status === 200) return { ok: false, motivo: motivoCanal(data, "el código no es correcto, ya se usó o expiró.") };
  if (res.status === 429) throw new HttpError(429, `No se pudo verificar el código: ${motivoCanal(data, "demasiados intentos.")}`);
  throw new HttpError(502, `El canal del código no pudo verificarlo: ${motivoCanal(data, "no se pudo verificar.")}`);
}

/** Reemplaza `password` (virtual) por su hash antes de guardar. */
export async function withHash(p: ServerPlugin, u: Record<string, unknown>): Promise<void> {
  if (!u["password"]) return;
  u["hash"] = await hashPassword(String(u["password"]), state(p).pepper, state(p).iterations);
  u["password"] = undefined;
}

/** JWKS de un emisor de confianza, con caché de 5 minutos. */
async function getJwks(p: ServerPlugin, url: string): Promise<{ keys: JsonWebKey[] } | null> {
  const now = Date.now();
  const hit = state(p).jwksCache.get(url);
  if (hit && hit.exp > now) return hit.jwks as { keys: JsonWebKey[] };
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const jwks = await r.json() as { keys: Record<string, unknown>[] };
    state(p).jwksCache.set(url, { jwks, exp: now + TTL_JWKS_MS });
    return jwks as { keys: JsonWebKey[] };
  } catch {
    return null;
  }
}

/** Par ES256: el configurado (JWK) o uno efímero (se avisa al público para persistirlo). Se carga una vez. */
export function es256Keys(p: ServerPlugin): Promise<CryptoKeyPair> {
  const st = state(p);
  st.es256Keys ??= (async () => {
    const jwt = cfg(p).jwt;
    if (jwt?.privateJwk) {
      const privateKey = await importEs256PrivateKey(jwt.privateJwk as JsonWebKey);
      const publicKey = await importEs256PublicKey(jwt.publicJwk ? jwt.publicJwk as JsonWebKey : await crypto.subtle.exportKey("jwk", privateKey));
      return { privateKey, publicKey };
    }
    const kp = await generateEs256KeyPair();
    console.warn("identity ES256 sin llave persistida: par efímero. Guarda el JWK público: " + JSON.stringify(await crypto.subtle.exportKey("jwk", kp.publicKey)));
    return kp;
  })();
  return st.es256Keys;
}

/** Firma los claims con el algoritmo configurado. */
export async function firmar(p: ServerPlugin, claims: JwtClaims): Promise<string> {
  if (state(p).alg === ALG_ES256) return signJwtEs256(claims, (await es256Keys(p)).privateKey, cfg(p).jwt?.kid ?? undefined);
  return signJwt(claims, state(p).secret);
}

/** Verifica firma, algoritmo, emisor y vigencia con la llave propia. */
export async function verificarToken(p: ServerPlugin, token: string): Promise<JwtClaims> {
  const issuer = cfg(p).issuer;
  const opciones = issuer === undefined ? {} : { issuer };
  if (state(p).alg === ALG_ES256) return verifyJwtEs256(token, (await es256Keys(p)).publicKey, opciones);
  return verifyJwt(token, state(p).secret, opciones);
}

/** Verifica un token ES256 contra los emisores de confianza. Devuelve la sesión externa o null si ninguno la valida. */
export async function verifyExternal(p: ServerPlugin, token: string): Promise<SessionInfo | null> {
  const issuers = state(p).trustedIssuers;
  if (!issuers.length) return null;
  let header: { alg?: string; kid?: string } | null = null;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlDecode(token.split(".")[0] ?? "")));
  } catch {
    return null;
  }
  if (!header || header.alg !== ALG_ES256) return null;
  for (const iss of issuers) {
    const jwks = await getJwks(p, iss.jwksUrl);
    if (!jwks) continue;
    const key = header.kid ? jwks.keys.find((k) => (k as { kid?: string }).kid === header.kid) : jwks.keys[0];
    if (!key) continue;
    try {
      const claims = await verifyJwtEs256(token, await importEs256PublicKey(key), iss.issuer ? { issuer: iss.issuer } : {});
      return { id: claims.sub, claims: { ...claims, __external: iss.name } };
    } catch {
      continue;
    }
  }
  return null;
}

/** Un intento de login en la auditoría. */
export async function registrarIntento(p: ServerPlugin, resultado: string, motivo: string | null, dev: DeviceInfo, usuario: string | null): Promise<void> {
  await p.controllers["intentos"]!.post({ iusuario: usuario ?? null, ip: dev.ip, user_agent: dev.userAgent, dispositivo: dev.dispositivo, so: dev.so, navegador: dev.navegador, resultado, motivo: motivo ?? null, creado: new Date() });
}

/** Un evento de seguridad en la auditoría. */
export async function registrarEvento(p: ServerPlugin, accion: string, dev: DeviceInfo, opts: { iusuario?: string | null; entidad?: string; entidadId?: string; jdata?: unknown } = {}): Promise<void> {
  await p.controllers["eventos"]!.post({ ievento: randomId(), iusuario: opts.iusuario ?? null, accion, entidad: opts.entidad ?? null, entidad_id: opts.entidadId ?? null, ip: dev.ip, user_agent: dev.userAgent, dispositivo: dev.dispositivo, jdata: opts.jdata ?? null, creado: new Date() });
}

/** Bloqueo activo por fuerza bruta: restante en segundos (0 = sin bloqueo). */
export async function bloqueoRestante(p: ServerPlugin, dev: DeviceInfo, usuario: string | null): Promise<number> {
  const st = state(p);
  const desde = Date.now() - st.ventanaMs;
  const recientes = await p.controllers["intentos"]!.select({ fields: ["iintento", "ip", "iusuario", "resultado", "creado"], orderBy: ["-creado"], limit: 500 });
  const fallos = fallosDe(recientes as FilaIntento[], dev.ip, usuario, desde);
  return restanteDeBloqueo(fallos, Date.now(), st.maxAttempts, st.lockSeconds);
}

/** ¿Es la primera vez que este usuario entra desde este equipo? */
export async function dispositivoNuevo(p: ServerPlugin, iusuario: string, dev: DeviceInfo): Promise<boolean> {
  const sesiones = p.controllers["sesiones"]!;
  const previas = await sesiones.select({ fields: ["jti", "huella"], where: { iusuario }, limit: 1 });
  if (!previas.length) return false;
  const mismaHuella = await sesiones.select({ fields: ["jti"], where: { iusuario, huella: dev.huella }, limit: 1 });
  return esDispositivoNuevo(true, mismaHuella.length > 0);
}

/** Viaje imposible básico: cambio de IP en menos de `travel.minMinutes` respecto del último login correcto. */
export async function viajeImposible(p: ServerPlugin, iusuario: string, dev: DeviceInfo, ahora: number): Promise<boolean> {
  const st = state(p);
  const [ultimo] = await p.controllers["intentos"]!.select({ fields: ["ip", "creado"], where: { iusuario, resultado: RESULTADO_OK }, orderBy: ["-creado"], limit: 1 });
  const haceMinutos = ultimo ? (ahora - marcaDeTiempo(ultimo.creado)) / 60_000 : 0;
  return esViajeImposible(ultimo?.ip ?? null, dev.ip, haceMinutos, st.travelMinMinutes, st.travelEnabled);
}
