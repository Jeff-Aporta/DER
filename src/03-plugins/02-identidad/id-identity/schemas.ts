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
// ===================================================================================== clave corta, identidades, invitaciones y usuarios locales

/** Un canal: con qué se reconoce a la persona (`whatsapp`, `telegram`…). Lo nombra la app. */
const ZCanal = z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/, "El canal va en minúsculas, sin espacios");
/**
 * Zod de la clave corta: las esperas (en segundos) tras cada fallo —después del último se cierra—, los topes de fallos por
 * dirección de red y por app en una ventana, los canales por los que se busca a quien entra y las claves prohibidas de más.
 */
export const ZClaveCortaConfig = z.strictObject({ esperas: z.array(z.number().int().nonnegative()).min(1).default([0, 0, 30, 120]), topeRed: z.number().int().positive().default(20), topeApp: z.number().int().positive().default(200), ventana: z.number().int().positive().default(900), canales: z.array(ZCanal).min(1).default(["whatsapp"]), pais: z.string().regex(/^\d{1,4}$/).default("57"), comunes: z.array(z.string()).default([]) });
/** Configuración de la clave corta ya validada. */
export type ClaveCortaConfig = z.infer<typeof ZClaveCortaConfig>;
/** Cuántos caracteres tiene la clave corta. */
export const LARGO_CLAVE_CORTA = 4;

/** Zod de una identidad por enlazar: el canal, su valor y con qué cuenta de negocio se vio. */
export const ZIdentidadInput = z.strictObject({ iusuario: z.string().min(1).max(120), canal: ZCanal, valor: z.string().trim().min(1).max(200), cuenta: z.string().max(120).nullish(), verificada: z.boolean().default(false) });
/** Una identidad por enlazar. */
export type IdentidadInput = z.input<typeof ZIdentidadInput>;
/** Una identidad de una persona en un canal. */
export type Identidad = { iusuario: string; canal: string; valor: string; cuenta: string | null; verificada: boolean };

/** Horas que vive una invitación si no se dice otra cosa. */
const HORAS_INVITACION = 48;
/** Zod de una invitación por crear. */
export const ZInvitacionInput = z.strictObject({ iusuario: z.string().min(1).max(120), canal: ZCanal, creadaPor: z.string().min(1).max(120), horas: z.number().positive().max(720).default(HORAS_INVITACION) });
/** Una invitación por crear. */
export type InvitacionInput = z.input<typeof ZInvitacionInput>;
/** Una invitación recién creada: el código se ve solo aquí (en la base queda su huella). */
export type InvitacionCreada = { invitacion: string; codigo: string; expira: string };
/** Zod de una invitación por canjear: el código y la identidad que lo mandó. */
export const ZCanjeInput = z.strictObject({ codigo: z.string().trim().min(1).max(40), canal: ZCanal, valor: z.string().trim().min(1).max(200), cuenta: z.string().max(120).nullish() });
/** Una invitación por canjear. */
export type CanjeInput = z.infer<typeof ZCanjeInput>;

/** Zod de un usuario local por crear. El teléfono es un dato: no sirve para entrar ni recibe códigos. */
export const ZLocalInput = z.strictObject({ app: z.string().min(1).max(60), apodo: z.string().trim().min(1), password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(200).optional(), nombre: z.string().max(200).nullish(), telefono: z.string().max(40).nullish() });
/** Un usuario local por crear. */
export type LocalInput = z.infer<typeof ZLocalInput>;
/** Un usuario local creado: la contraseña inicial se ve una sola vez. */
export type LocalCreado = { iusuario: string; apodo: string; password: string };
/** Un usuario local tal como se lista. */
export type UsuarioLocal = { iusuario: string; app: string; apodo: string; debeCambiar: boolean };

/** Zod del body de `POST usuarios/login/clave`: el teléfono o la referencia, la clave y el secreto del equipo. */
export const ZLoginClaveInput = z.strictObject({ identificador: z.string().trim().min(1, "Falta el teléfono").max(200), clave: z.string().min(1, "Falta la clave").max(20), equipo: z.string().max(200).optional() });
/** Body de `POST usuarios/login/clave`. */
export type LoginClaveInput = z.infer<typeof ZLoginClaveInput>;
/** Zod del body de `POST usuarios/login/local`: `nueva` se exige en la primera entrada. */
export const ZLoginLocalInput = z.strictObject({ apodo: z.string().trim().min(1, "Falta el apodo").max(200), password: z.string().min(1, "Falta la contraseña").max(200), nueva: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(200).optional() });
/** Body de `POST usuarios/login/local`. */
export type LoginLocalInput = z.infer<typeof ZLoginLocalInput>;
/** Zod del body de `PUT usuario/clave-corta`: `actual` se exige si ya hay una. */
export const ZCambiarClaveInput = z.strictObject({ nueva: z.string().min(1, "Falta la clave").max(20), actual: z.string().max(20).optional() });
/** Body de `PUT usuario/clave-corta`. */
export type CambiarClaveInput = z.infer<typeof ZCambiarClaveInput>;

/** Por qué no se entró: la clave no cuadra, hay que esperar, se cerró, el equipo es nuevo, la cuenta está inactiva o falta cambiar la contraseña. */
export type MotivoEntrada = "clave" | "espera" | "cerrada" | "equipo_nuevo" | "inactivo" | "debe_cambiar";
/** El mensaje de una clave corta que no entra: el mismo exista o no la cuenta. */
export const CLAVE_INVALIDA = "El teléfono o la clave no son correctos";
/** Un contador guardado: cuántos van, desde cuándo y hasta cuándo se espera (milisegundos); `version` ordena a los que compiten. */
export type Freno = { cuenta: number; desde: number; hasta: number; version: number };
/** El aviso que recibe `services.avisar` cuando una app llega a su tope de fallos. */
export type AvisoIdentidad = { tipo: "tope_app"; app: string; fallos: number };

// ===================================================================================== configuración

/**
 * Configuración del plugin de identidad (`createServer(identityServer, { db, cfg })`): `secret` firma el JWT HS384 (mín. 32,
 * admite `"env:NOMBRE"`); `pepper` del hash (si falta, `secret`); `expiresIn` segundos (default 172800 = 48 h, `VIGENCIA_JWT_DEFECTO`); `renovable` (default `true`) habilita `POST usuario/renovar`; `cookie` nombre de la cookie HttpOnly de sesión (login la deja, `extract` la lee si no hay `Authorization`; sin él no hay cookie); `issuer` claim `iss`;
 * `iterations` PBKDF2 (default 100000); `admin` usuario que crea `seed()`; `security` endurecimiento; `jwt` modo de firma;
 * `trustProxy` saltos de confianza para la IP real; `trustedIssuers` emisores externos.
 */
export type IdentityConfig = { secret: string; pepper?: string; expiresIn?: number; issuer?: string; iterations?: number; admin?: { usuario: string; password: string; nombre?: string}; security?: IdentitySecurityConfig; jwt?: IdentityJwtConfig; trustProxy?: number; trustedIssuers?: TrustedIssuer[]; renovable?: boolean; cookie?: string; otp?: IdentityOtpConfig; clave?: z.input<typeof ZClaveCortaConfig>; locales?: boolean};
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
export const ZIdentityConfig = z.object({ secret: z.string().min(1, "secret es obligatorio"), pepper: z.string().min(32, "pepper debe tener al menos 32 caracteres").optional(), expiresIn: z.number().int().positive().optional(), issuer: z.string().optional(), iterations: z.number().int().min(10000).max(100000).optional(), admin: z.object({ usuario: z.string().min(1), password: z.string().min(8), nombre: z.string().optional() }).strict().optional(), security: ZIdentitySecurityConfig.optional(), trustProxy: z.number().int().min(0).max(10).optional(), trustedIssuers: z.array(z.object({ name: z.string().min(1), jwksUrl: z.string().url(), issuer: z.string().optional() }).strict()).optional(), jwt: z.object({ alg: z.enum([ALG_HS384, ALG_ES256]).optional(), kid: z.string().min(1).optional(), privateJwk: z.record(z.string(), z.unknown()).optional(), publicJwk: z.record(z.string(), z.unknown()).optional() }).strict().optional(), renovable: z.boolean().optional(), cookie: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "cookie: nombre de cookie (A-Z, 0-9, _ y -)").optional(), otp: ZIdentityOtpConfig.optional(), clave: ZClaveCortaConfig.optional(), locales: z.boolean().optional() }).strict();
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
export type LoginResult = { token: string; tipo: "Bearer"; expira: string; usuario: { iusuario: string; nombre: string | null }; equipo?: string };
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
export const DEFAULT_PHONE_FIELD = "telefono";
/** El propósito que ve el canal por defecto. */
export const PROPOSITO_OTP_DEFECTO = "otp";
/** Estado derivado de la configuración que el server de identidad guarda en `plugin.state` (lo arma `setup`). */
export type IdentityState = { secret: string; pepper: string; alg: "HS384" | "ES256"; iterations: number; expiresIn: number; trustProxy: number; trustedIssuers: TrustedIssuer[]; renovable: boolean; cookie: string | null; maxAttempts: number; windowSeconds: number; lockSeconds: number; blockNewDevice: boolean; travelEnabled: boolean; travelMinMinutes: number; travelBlock: boolean; minLength: number; ventanaMs: number; jwksCache: Map<string, JwksCacheEntry>; es256Keys?: Promise<CryptoKeyPair>; hashDeNadie?: Promise<string>; otp: IdentityOtpConfig | null};

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_IDENTIDAD: McpPluginDef = {
  entidades: ["usuarios"],
  acciones: ["listar", "ver"],
  procedimientos: ["login", "renovar", "logout", "logoutAll", "sessions", "password", "events", "otpSolicitar", "otpVerificar", "loginClave", "loginLocal", "cambiarClave"],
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
    loginClave: "Entra con el telefono y la clave corta desde un equipo conocido.",
    loginLocal: "Entra con el apodo y la contrasena de un usuario de la app.",
    cambiarClave: "Pone o cambia la clave corta del usuario de la sesion.",
  },
  fichas: {
    logoutAll: { resumen: "Cerrar tu sesión en todos los dispositivos", delicada: true },
  },
  sinHerramienta: {
    login: "Pide la contraseña: las contraseñas no pasan por el chat.",
    renovar: "Devuelve un token de sesión: los tokens no pasan por el chat.",
    logout: "Cierra la sesión del propio chat: se hace desde la pantalla.",
    password: "Pide la contraseña: las contraseñas no pasan por el chat.",
    otpSolicitar: "Es parte de entrar a la cuenta: se hace desde la pantalla de entrada.",
    otpVerificar: "Pide un código de un solo uso: los códigos no pasan por el chat.",
    loginClave: "Pide la clave corta: las claves no pasan por el chat.",
    loginLocal: "Pide la contraseña: las contraseñas no pasan por el chat.",
    cambiarClave: "Pide la clave corta: las claves no pasan por el chat.",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_IDENTITY: readonly RenombreTabla[] = [
  { de: "identity_usuarios", a: "id_usuarios" },
  { de: "identity_sesiones", a: "id_sesiones" },
  { de: "identity_intentos", a: "id_intentos" },
  { de: "identity_eventos", a: "id_eventos" },
];
