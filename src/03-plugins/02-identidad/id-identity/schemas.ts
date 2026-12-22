/**
 * schemas.ts (plugin de identidad) — tipos (uno por línea) y contratos Zod compartidos por client y server. Sólo `zod`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { z } from "zod";

import type { DeviceInfo, JwtClaims, RenombreTabla, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Algoritmo de firma simétrico del JWT de sesión (el de por defecto). */
export const ALG_HS384 = "HS384";
/** Algoritmo de firma asimétrico del JWT de sesión (la llave pública se publica en el JWKS). */
export const ALG_ES256 = "ES256";
/** Resultado de un intento de login correcto (en la auditoría de intentos). */
export const RESULTADO_OK = "ok";

/** Política de contraseña (mínimos): `minLength` default 8, nunca menos de 8. */
export type IdentityPasswordPolicy = { minLength?: number};
/** Viaje imposible básico: sin geolocalización, un cambio de IP en una ventana corta es sospechoso. `block` bloquea además de auditar. */
export type IdentityTravelConfig = { enabled?: boolean; minMinutes?: number; block?: boolean};
/** Endurecimiento del login: fallos permitidos por IP o usuario en `windowSeconds` (default 5 / 900), duración del bloqueo, dispositivo nuevo, viaje imposible, política de contraseña. */
export type IdentitySecurityConfig = { maxAttempts?: number; windowSeconds?: number; lockSeconds?: number; blockNewDevice?: boolean; travel?: IdentityTravelConfig; password?: IdentityPasswordPolicy};
/** Modo de firma del JWT: `HS384` (simétrico, default) o `ES256` (asimétrico: `privateJwk` firma, `publicJwk` verifica y se publica en el JWKS). */
export type IdentityJwtConfig = { alg?: "HS384" | "ES256"; kid?: string; privateJwk?: Record<string, unknown>; publicJwk?: Record<string, unknown> };
/** Emisor de confianza: tokens ES256 firmados por las llaves de su JWKS se aceptan. */
export type TrustedIssuer = { name: string; jwksUrl: string; issuer?: string};
/**
 * Configuración del OTP (código de un solo uso por WhatsApp): `canal` es el servicio HTTP que emite y valida el
 * código (`POST <canal>/otp` y `POST <canal>/otp/verificar`, con la cabecera `x-admin-token`), `adminToken` es su
 * token de administración (admite `"env:NOMBRE"`), `phoneId` el número del que sale el mensaje, `ttl` la vida del
 * código en segundos (default 600), `maxIntentos` los intentos antes de anularlo (default 5), `proposito` el motivo
 * que ve el canal (default `otp`), `pais` el prefijo telefónico en E.164 (default `57`), `campo` la columna del
 * usuario donde vive el teléfono (default `telefono`) y `actor` quien emite el código en la auditoría (default
 * `sistema-otp`).
 */
export type IdentityOtpConfig = { canal: string; adminToken?: string; phoneId?: string; ttl?: number; maxIntentos?: number; proposito?: string; pais?: string; campo?: string; actor?: string; canalNombre?: string };
/**
 * Configuración del plugin de identidad (`createServer(identityServer, { db, cfg })`): `secret` firma el JWT HS384 (mín. 32,
 * admite `"env:NOMBRE"`); `pepper` del hash (si falta, `secret`); `expiresIn` segundos (default 172800 = 48 h, `VIGENCIA_JWT_DEFECTO`); `renovable` (default `true`) habilita `POST usuario/renovar`; `cookie` nombre de la cookie HttpOnly de sesión (login la deja, `extract` la lee si no hay `Authorization`; sin él no hay cookie); `issuer` claim `iss`;
 * `iterations` PBKDF2 (default 100000); `admin` usuario que crea `seed()`; `security` endurecimiento; `jwt` modo de firma;
 * `trustProxy` saltos de confianza para la IP real; `trustedIssuers` emisores externos.
 */
export type IdentityConfig = { secret: string; pepper?: string; expiresIn?: number; issuer?: string; iterations?: number; admin?: { usuario: string; password: string; nombre?: string}; security?: IdentitySecurityConfig; jwt?: IdentityJwtConfig; trustProxy?: number; trustedIssuers?: TrustedIssuer[]; renovable?: boolean; cookie?: string; otp?: IdentityOtpConfig};
/**
 * Zod estricto de `IdentitySecurityConfig` (rangos de intentos, ventanas, politica).
 *
 * Sin anotacion `ZodOf<IdentitySecurityConfig>`: esa config anida schemas (`travel`, `password`) y `ZodOf` solo
 * ensancha el primer nivel; el tipo sale del Zod, que ya lo declara.
 */
export const ZIdentitySecurityConfig = z.object({ maxAttempts: z.number().int().min(1).max(100).optional(), windowSeconds: z.number().int().min(1).max(86_400).optional(), lockSeconds: z.number().int().min(1).max(86_400).optional(), blockNewDevice: z.boolean().optional(), travel: z.object({ enabled: z.boolean().optional(), minMinutes: z.number().int().min(0).max(1440).optional(), block: z.boolean().optional() }).strict().optional(), password: z.object({ minLength: z.number().int().min(8).max(256).optional() }).strict().optional() }).strict();
/**
 * Zod estricto de `IdentityOtpConfig` (el canal, la vida del código y el límite de intentos).
 *
 * Sin anotacion `ZodOf<IdentityOtpConfig>`: el tipo sale del Zod, que ya lo declara.
 */
export const ZIdentityOtpConfig = z.object({ canal: z.string().min(1, "canal es obligatorio"), adminToken: z.string().optional(), phoneId: z.string().optional(), ttl: z.number().int().min(30).max(3600).optional(), maxIntentos: z.number().int().min(1).max(10).optional(), proposito: z.string().min(1).max(40).optional(), pais: z.string().regex(/^\d{1,4}$/, "pais: el prefijo telefonico en digitos").optional(), campo: z.string().min(1).max(40).optional(), actor: z.string().min(1).max(60).optional(), canalNombre: z.string().min(1).max(40).optional() }).strict();
/**
 * Zod estricto de `IdentityConfig` (claves desconocidas se rechazan).
 *
 * Sin anotacion `ZodOf<IdentityConfig>`: esa config anida schemas (`admin`, `security`, `jwt`, `trustedIssuers`) y
 * `ZodOf` solo ensancha el primer nivel; el tipo sale del Zod, que ya lo declara.
 */
export const ZIdentityConfig = z.object({ secret: z.string().min(1, "secret es obligatorio"), pepper: z.string().min(32, "pepper debe tener al menos 32 caracteres").optional(), expiresIn: z.number().int().positive().optional(), issuer: z.string().optional(), iterations: z.number().int().min(10000).max(100000).optional(), admin: z.object({ usuario: z.string().min(1), password: z.string().min(8), nombre: z.string().optional() }).strict().optional(), security: ZIdentitySecurityConfig.optional(), trustProxy: z.number().int().min(0).max(10).optional(), trustedIssuers: z.array(z.object({ name: z.string().min(1), jwksUrl: z.string().url(), issuer: z.string().optional() }).strict()).optional(), jwt: z.object({ alg: z.enum([ALG_HS384, ALG_ES256]).optional(), kid: z.string().min(1).optional(), privateJwk: z.record(z.string(), z.unknown()).optional(), publicJwk: z.record(z.string(), z.unknown()).optional() }).strict().optional(), renovable: z.boolean().optional(), cookie: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "cookie: nombre de cookie (A-Z, 0-9, _ y -)").optional(), otp: ZIdentityOtpConfig.optional() }).strict();
/** Vigencia por defecto del JWT de sesión: 48 h (en segundos). Durante ese tiempo no se vuelve a pedir login; `renovar` la extiende. */
export const VIGENCIA_JWT_DEFECTO = 172_800;
/** El mensaje de credenciales inválidas: el mismo para usuario inexistente, contraseña que no cuadra y usuario inactivo (no se filtra cuál fue). */
export const CREDENCIALES_INVALIDAS = "Usuario o contraseña inválidos";
/** Cada cuánto se refresca `ultimo_acceso` de una sesión (evita una escritura por request). */
export const ULTIMO_ACCESO_MS = 60_000;
/** El encabezado de autorización que lleva el token: `Bearer <token>`. */
export const PATRON_BEARER = /^Bearer\s+(\S+)$/i;
/** Cuánto se cachea el JWKS de un emisor de confianza (en milisegundos). */
export const TTL_JWKS_MS = 300_000;
/** El dispositivo cuando la petición no trae ninguno (un login en proceso, sin `request`). */
export const DISPOSITIVO_DESCONOCIDO: DeviceInfo = { ip: "desconocido", userAgent: "", dispositivo: "desconocido", so: "desconocido", navegador: "desconocido", huella: "" };
/** Entrada del caché de JWKS por URL. */
export type JwksCacheEntry = { jwks: { keys: Record<string, unknown>[] }; exp: number };
/** Body de `POST /login`. */
export type LoginInput = { usuario: string; password: string };
/** Zod del body de login (mismo en client y server). */
export const ZLoginInput: z.ZodType<LoginInput> = z.object({ usuario: z.string().min(1, "Falta el usuario"), password: z.string().min(1, "Falta la contraseña") }).strict();
/** Respuesta de `POST /login`. */
export type LoginResult = { token: string; tipo: "Bearer"; expira: string; usuario: { iusuario: string; nombre: string | null } };
/** Resultado de un intento de login (auditoría). */
export type LoginOutcome = "ok" | "fallo" | "bloqueado";
/** Motivo del intento: qué se decidió y por qué. */
export type LoginReason = "credenciales" | "usuario_inexistente" | "usuario_inactivo" | "bloqueo" | "dispositivo_nuevo" | "viaje_imposible" | "politica_password";
/** Los claims, el dispositivo y el almacén son CONTRATOS DEL NÚCLEO: el plugin los reexporta (su API pública no cambia). */
export type { DeviceInfo, JwtClaims };
export { ZJwtClaims } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Sesión activa tal como la ve `GET /sessions` (sin token); `actual` marca la que consulta. */
export type SessionInfoView = { jti: string; emitido: string | null; expira: string | null; ultimoAcceso: string | null; ip: string | null; userAgent: string | null; dispositivo: string | null; so: string | null; navegador: string | null; actual: boolean };
/** Evento de auditoría tal como lo ve `GET /events`. */
export type AuditEventInfo = { ievento: string; iusuario: string | null; accion: string; entidad: string | null; entidadId: string | null; ip: string | null; userAgent: string | null; dispositivo: string | null; jdata: unknown; creado: string | null };
/** Filtros de `GET /events`. */
export type AuditQuery = { iusuario?: string; accion?: string; desde?: string; hasta?: string; limit?: number; offset?: number};
/** Zod de los filtros de `events` (coerción de `limit`/`offset`, fechas válidas). */
export const ZAuditQuery: ZodOf<AuditQuery> = z.object({ iusuario: z.string().min(1).optional(), accion: z.string().min(1).optional(), desde: z.string().min(1).optional(), hasta: z.string().min(1).optional(), limit: z.coerce.number().int().min(1).max(500).optional(), offset: z.coerce.number().int().min(0).optional() }).strict().refine((q) => q.desde === undefined || !Number.isNaN(new Date(q.desde).getTime()), { message: "desde no es una fecha válida", path: ["desde"] }).refine((q) => q.hasta === undefined || !Number.isNaN(new Date(q.hasta).getTime()), { message: "hasta no es una fecha válida", path: ["hasta"] });
/** Body de `PUT /password`. */
export type PasswordChangeInput = { actual: string; nueva: string };
/** Zod del body de cambio de contraseña (nueva ≥ 8). */
export const ZPasswordChangeInput: z.ZodType<PasswordChangeInput> = z.object({ actual: z.string().min(1, "Falta la contraseña actual"), nueva: z.string().min(8, "La contraseña debe tener al menos 8 caracteres") }).strict();
/** Fila de la tabla de usuarios (la que lee el server en el login). */
export type FilaUsuario = { iusuario: string; nombre: string | null; hash: string | null; bactivo: boolean | null };
/** Fila de la tabla de sesiones (la que lee el server). */
export type FilaSesion = { jti: string; iusuario: string | null; emitido: Date | string | number | null; expira: Date | string | number | null; brevocado: boolean | null; ip: string | null; user_agent: string | null; dispositivo: string | null; so: string | null; navegador: string | null; huella: string | null; ultimo_acceso: Date | string | number | null };
/** Fila de la tabla de eventos (la auditoría que lee el server). */
export type FilaEvento = { ievento: string; iusuario: string | null; accion: string; entidad: string | null; entidad_id: string | null; ip: string | null; user_agent: string | null; dispositivo: string | null; jdata: unknown; creado: Date | string | number | null };
/** Fila de la tabla de intentos (los fallos de login). */
export type FilaIntento = { iintento: number; iusuario: string | null; ip: string | null; user_agent: string | null; dispositivo: string | null; so: string | null; navegador: string | null; resultado: string; motivo: string | null; creado: Date | string | number | null };
/** Body de `POST usuarios/otp` (pedir un código de un solo uso). */
export type OtpSolicitarInput = { telefono: string };
/** Zod del body de pedir código (mismo en client y server). */
export const ZOtpSolicitarInput: z.ZodType<OtpSolicitarInput> = z.object({ telefono: z.string().min(4, "Falta el número de teléfono").max(40, "El número es demasiado largo") }).strict();
/** Body de `POST usuarios/otp/verificar` (entregar el código recibido). */
export type OtpVerificarInput = { telefono: string; codigo: string };
/** Zod del body de verificar el código. */
export const ZOtpVerificarInput: z.ZodType<OtpVerificarInput> = z.object({ telefono: z.string().min(4, "Falta el número de teléfono").max(40, "El número es demasiado largo"), codigo: z.string().min(4, "Falta el código").max(10, "El código es demasiado largo") }).strict();
/** Respuesta de `POST usuarios/otp`: se envió el código y hasta cuándo vive. */
export type OtpSolicitarResult = { ok: boolean; enviado: boolean; telefono: string; expira_en: string | null };
/** El código está vivo y se puede verificar. */
export const OTP_PENDIENTE = "pendiente";
/** El código se verificó bien (ya no sirve). */
export const OTP_USADO = "usado";
/** El código se anuló porque se agotaron los intentos. */
export const OTP_AGOTADO = "agotado";
/** El código venció antes de que se verificara. */
export const OTP_EXPIRADO = "expirado";
/** Quien emite el código en la auditoría (no es una persona: es el sistema). */
export const ACTOR_OTP = "sistema-otp";
/** Vida del código por defecto, en segundos (10 minutos). */
export const TTL_OTP_DEFECTO = 600;
/** Intentos por defecto antes de anular el código. */
export const MAX_INTENTOS_OTP_DEFECTO = 5;
/** El prefijo telefónico por defecto (Colombia). */
export const PAIS_OTP_DEFECTO = "57";
/** La columna del usuario donde vive el teléfono (por defecto `telefono`). */
export const CAMPO_TELEFONO_DEFECTO = "telefono";
/** El propósito que ve el canal por defecto. */
export const PROPOSITO_OTP_DEFECTO = "otp";
/** Estado derivado de la configuración que el server de identidad guarda en `plugin.state` (lo arma `setup`). */
export type IdentityState = { secret: string; pepper: string; alg: "HS384" | "ES256"; iterations: number; expiresIn: number; trustProxy: number; trustedIssuers: TrustedIssuer[]; renovable: boolean; cookie: string | null; maxAttempts: number; windowSeconds: number; lockSeconds: number; blockNewDevice: boolean; travelEnabled: boolean; travelMinMinutes: number; travelBlock: boolean; minLength: number; ventanaMs: number; jwksCache: Map<string, JwksCacheEntry>; es256Keys?: Promise<CryptoKeyPair>; otp: IdentityOtpConfig | null};

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_IDENTIDAD: McpPluginDef = {
  entidades: ["usuarios"],
  acciones: ["listar", "ver"],
  procedimientos: ["login", "renovar", "logout", "logoutAll", "sessions", "password", "events", "otpSolicitar", "otpVerificar"],
  descripciones: {
    login: "Inicia sesion con usuario y contrasena y devuelve el token.",
    renovar: "Emite otro token de la misma sesion, con la vigencia completa.",
    logout: "Revoca la sesion actual.",
    logoutAll: "Cierra la cuenta en todos los dispositivos.",
    sessions: "Las sesiones vigentes del usuario (con IP, dispositivo y ultimo acceso).",
    password: "Cambia la contrasena del usuario de la sesion.",
    events: "La auditoria de identidad, filtrable por usuario, accion y rango de fechas.",
    otpSolicitar: "Pide un codigo de un solo uso y lo manda por WhatsApp al numero dado.",
    otpVerificar: "Verifica el codigo recibido y abre la sesion si es correcto.",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_IDENTITY: readonly RenombreTabla[] = [
  { de: "identity_usuarios", a: "id_usuarios" },
  { de: "identity_sesiones", a: "id_sesiones" },
  { de: "identity_intentos", a: "id_intentos" },
  { de: "identity_eventos", a: "id_eventos" },
];
