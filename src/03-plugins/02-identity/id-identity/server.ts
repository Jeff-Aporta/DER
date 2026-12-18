/**
 * Plugin de identidad (server): el JSON transversal con sus particularidades inyectadas (`Obj.insert`): hash de la
 * contraseña, columna `hash` oculta, handlers de los paths de `usuarios` (y del JWKS), puerta `extract` (JWT → sesión) y
 * las operaciones en proceso (`auth.login`, `auth.verify`, `auth.logout`...), que son las mismas funciones que usan los handlers.
 *
 * Aquí NO hay lógica: el catálogo de funciones la tiene (`fns/index.ts`: las reglas puras del login, la cookie, los claims y las
 * vistas; `fns/server.ts`: el puente con el server —estado, hash, llaves ES256, firma, verificación y auditoría—); este
 * fichero CABLEA (lee la base, llama al catálogo y devuelve).
 *
 * ```ts
 * const auth = createServer(identityServer, { db, cfg: { secret: "env:JWT_SECRET", admin: { usuario: "admin", password: "env:ADMIN_PASSWORD" } } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth] });   // `extract` entra al registro si no hay otra
 * await router.seed();                                                           // tablas + usuario admin
 * const sesion = await auth.verify(token);                                       // en proceso, sin HTTP
 * ```
 * Endurecimiento del login (`cfg.security`): audita cada intento (IP real, user-agent, SO, navegador, dispositivo, resultado y
 * motivo); bloquea por N fallos por IP o usuario en una ventana; detecta dispositivo nuevo y viaje imposible básico.
 * Es hermético: no depende del plugin de permisos (y viceversa); el consumidor puede usar cualquiera con su propio sistema.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { HttpError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo, Where } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { hashPassword, randomId, verifyPassword } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { deviceInfo } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { identity } from "./client.ts";
import { claimsOf, conCookie, setCookie, deviceOf, reasonOfLogin, eventsOf, jtiOf, resultOf, requireSession, stateDe, tokenFromHeader, tokenFromCookie, touchesRefresh, viewsOfSession, whereOfEvents } from "./fns/index.ts";
import { lockRestante, cfg, deviceNew, es256Keys, firmar, registerEvent, registerIntento, state, verifyToken, verifyExternal, tripImpossible, withHash } from "./fns/server.ts";
import { RENAMES_IDENTITY } from "./schemas.ts";
import type { AuditEventInfo, AuditQuery, DeviceInfo, FilaEvento, SessionRow, RowUsuario, LoginResult, SessionInfoView } from "./schemas.ts";
import { CREDENTIALS_INVALID, ZAuditQuery, ZIdentityConfig, ZLoginInput, ZPasswordChangeInput, MCP_IDENTITY } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de identidad: `identity` + particularidades. */
export const identityServer: ServerPluginDef = Obj.insert(identity, {
  renombres: RENAMES_IDENTITY,
  mcp: MCP_IDENTITY,
  cfg: ZIdentityConfig,
  entities: {
    usuarios: {
      hidden: ["hash"],
      actions: {
        async post(this: any, u: any, _ctx: unknown, next: (u: any) => Promise<any>) {
          u.creado ??= new Date();
          await withHash(this.plugin, u);
          return next(u);
        },
        async put(this: any, u: any, _ctx: unknown, next: (u: any) => Promise<any>) {
          await withHash(this.plugin, u);
          return next(u);
        },
        async postList(this: any, list: any[], _ctx: unknown, next: (l: any[]) => Promise<any[]>) {
          for (const u of list) await withHash(this.plugin, u);
          return next(list);
        },
        async putList(this: any, list: any[], _ctx: unknown, next: (l: any[]) => Promise<any[]>) {
          for (const u of list) await withHash(this.plugin, u);
          return next(list);
        },
      },
      paths: {
        login: {
          async handler(this: ServerPlugin, { body, request }: ExtraRouteInput): Promise<LoginResult | Response> {
            const result: LoginResult = await this["login"](body, request);
            return conCookie(state(this).cookie, result, request);
          },
          action: {
            /** Login en proceso (lo mismo que `POST usuarios/login`). `req` alimenta la auditoría; sin él se registra como `desconocido`. */
            fn: async function login(this: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> {
              const parsed = ZLoginInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Credenciales inválidas");
              const { usuario, password } = parsed.data;
              const st = state(this);
              const dev = req ? await deviceInfo(req, st.trustProxy) : { ...deviceOf(), huella: randomId(8) };
              const restante = await lockRestante(this, dev, usuario);
              if (restante > 0) {
                await registerIntento(this, "bloqueado", "bloqueo", dev, usuario);
                await registerEvent(this, "bloqueo", dev, { iusuario: usuario, jdata: { restante } });
                throw new HttpError(429, `Demasiados intentos fallidos. Reintenta en ${restante} segundos`);
              }
              const [u] = await this.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre", "hash", "bactivo"], where: { iusuario: usuario } });
              const valido = u?.hash ? await verifyPassword(password, u.hash, st.pepper) : false;
              const reason = reasonOfLogin(u as RowUsuario | undefined, valido);
              if (reason) {
                await registerIntento(this, "fallo", reason, dev, usuario);
                throw new HttpError(401, CREDENTIALS_INVALID);
              }
              const iusuario = String(u.iusuario);
              const ahora = Date.now();
              const nuevo = await deviceNew(this, iusuario, dev);
              if (nuevo) await registerEvent(this, "dispositivo_nuevo", dev, { iusuario, jdata: { huella: dev.huella, so: dev.so, navegador: dev.navegador } });
              if (nuevo && st.blockNewDevice) {
                await registerIntento(this, "bloqueado", "dispositivo_nuevo", dev, usuario);
                throw new HttpError(403, "Dispositivo no reconocido. Inicia sesión desde un equipo autorizado");
              }
              if (await tripImpossible(this, iusuario, dev, ahora)) {
                await registerEvent(this, "viaje_imposible", dev, { iusuario, jdata: { ip: dev.ip } });
                if (st.travelBlock) {
                  await registerIntento(this, "bloqueado", "viaje_imposible", dev, usuario);
                  throw new HttpError(403, "Inicio de sesión desde una ubicación inesperada");
                }
              }
              const now = Math.floor(ahora / 1000);
              const jti = randomId();
              const exp = now + st.expiresIn;
              await this.controllers["sesiones"]!.post({ jti, iusuario, emitido: new Date(now * 1000), expira: new Date(exp * 1000), ip: dev.ip, user_agent: dev.userAgent, dispositivo: dev.dispositivo, so: dev.so, navegador: dev.navegador, huella: dev.huella, ultimo_acceso: new Date(ahora) });
              const issuer = cfg(this).issuer;
              const token = await firmar(this, claimsOf(iusuario, jti, now, exp, issuer ?? null, u.nombre ?? null));
              await registerIntento(this, "ok", null, dev, usuario);
              await registerEvent(this, "login", dev, { iusuario, jdata: { jti, dispositivoNuevo: nuevo } });
              return resultOf(token, iusuario, u.nombre ?? null, exp);
            },
          },
        },
        renovar: {
          async handler(this: ServerPlugin, { request }: ExtraRouteInput, ctx: ServerCtx): Promise<LoginResult | Response> {
            const result: LoginResult = await this["renovar"](requireSession(ctx.state));
            return conCookie(state(this).cookie, result, request);
          },
          action: {
            /**
             * Renueva la sesión de un token VIGENTE: misma sesión (`jti`), nueva vigencia completa (`expiresIn`, 48 h por
             * defecto) y un token nuevo. Una sesión revocada o un token vencido no se renuevan (401); `renovable: false` → 403.
             */
            fn: async function renovar(this: ServerPlugin, info: SessionInfo): Promise<LoginResult> {
              const st = state(this);
              if (!st.renovable) throw new HttpError(403, "La renovación de sesión está deshabilitada");
              const jti = jtiOf(info);
              const sessions = this.controllers["sesiones"]!;
              const session = await sessions.get({ jti });
              if (!session || session.brevocado || session.iusuario !== info.id) throw new HttpError(401, "Sesión cerrada o inexistente");
              const [u] = await this.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre"], where: { iusuario: info.id } });
              const name = typeof u?.nombre === "string" ? u.nombre : null;
              const now = Math.floor(Date.now() / 1000);
              const exp = now + st.expiresIn;
              await sessions.put({ jti, expira: new Date(exp * 1000), ultimo_acceso: new Date() });
              const issuer = cfg(this).issuer;
              const token = await firmar(this, claimsOf(info.id, jti, now, exp, issuer ?? null, name));
              await registerEvent(this, "renovar", deviceOf(), { iusuario: info.id, jdata: { jti } });
              return resultOf(token, info.id, name, exp);
            },
          },
        },
        logout: {
          async handler(this: ServerPlugin, { request }: ExtraRouteInput, ctx: ServerCtx): Promise<Response | undefined> {
            await this["logout"](requireSession(ctx.state));
            const name = state(this).cookie;
            if (!name) return undefined;
            return new Response(null, { status: 204, headers: { "set-cookie": setCookie(name, "", 0, request) } });
          },
          action: {
            /** Revoca la sesión del token (lo mismo que `DELETE usuario/logout`). */
            fn: async function logout(this: ServerPlugin, info: SessionInfo): Promise<void> {
              await this.controllers["sesiones"]!.put({ jti: jtiOf(info), brevocado: true });
            },
          },
        },
        logoutAll: {
          async handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx) {
            return { revocadas: await this["logoutAll"](requireSession(ctx.state), await deviceInfo(input.request, state(this).trustProxy)) };
          },
          action: {
            /** Revoca todas las sesiones vigentes del usuario y devuelve cuántas cerró (lo mismo que `DELETE usuario/logout/all`). */
            fn: async function logoutAll(this: ServerPlugin, info: SessionInfo, dev?: DeviceInfo): Promise<number> {
              const sessions = this.controllers["sesiones"]!;
              const current = await sessions.select({ fields: ["jti"], where: { iusuario: info.id, brevocado: false } });
              for (const s of current) await sessions.put({ jti: s.jti, brevocado: true });
              if (dev) await registerEvent(this, "logout_all", dev, { iusuario: info.id, jdata: { revocadas: current.length } });
              return current.length;
            },
          },
        },
        sessions: {
          handler(this: ServerPlugin, _input: ExtraRouteInput, ctx: ServerCtx) { return this["sessions"](requireSession(ctx.state)); },
          action: {
            /** Sesiones vigentes del usuario, marcando la actual (lo mismo que `GET usuario/sessions`). */
            fn: async function sessions(this: ServerPlugin, info: SessionInfo): Promise<SessionInfoView[]> {
              const jtiActual = jtiOf(info);
              const ahora = Date.now();
              const current = await this.controllers["sesiones"]!.select({ where: { iusuario: info.id, brevocado: false }, orderBy: ["-emitido"] });
              return viewsOfSession(current as SessionRow[], jtiActual, ahora);
            },
          },
        },
        password: {
          async handler(this: ServerPlugin, { body, request }: ExtraRouteInput, ctx: ServerCtx) {
            return { revocadas: await this["changePassword"](requireSession(ctx.state), body, await deviceInfo(request, state(this).trustProxy)) };
          },
          action: {
            /** Cambia la contraseña (exige la actual, aplica la política) y revoca las demás sesiones (lo mismo que `PUT usuario/password`). */
            fn: async function password(this: ServerPlugin, info: SessionInfo, input: unknown, dev?: DeviceInfo): Promise<number> {
              const parsed = ZPasswordChangeInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos inválidos");
              const { actual, nueva } = parsed.data;
              const st = state(this);
              if (nueva.length < st.minLength) throw new ValidationError(`La contraseña debe tener al menos ${st.minLength} caracteres`);
              if (actual === nueva) throw new ValidationError("La nueva contraseña debe ser distinta de la actual");
              const users = this.controllers["usuarios"]!;
              const [u] = await users.select({ fields: ["iusuario", "hash"], where: { iusuario: info.id } });
              if (!u?.hash || !(await verifyPassword(actual, u.hash, st.pepper))) throw new HttpError(401, "La contraseña actual no coincide");
              await users.put({ iusuario: info.id, hash: await hashPassword(nueva, st.pepper, st.iterations) });
              const jtiActual = jtiOf(info);
              const sessions = this.controllers["sesiones"]!;
              const otras = (await sessions.select({ fields: ["jti"], where: { iusuario: info.id, brevocado: false } })).filter((s) => s.jti !== jtiActual);
              for (const s of otras) await sessions.put({ jti: s.jti, brevocado: true });
              if (dev) await registerEvent(this, "password", dev, { iusuario: info.id, jdata: { sesionesRevocadas: otras.length } });
              return otras.length;
            },
            nombre: "changePassword",
          },
        },
        events: {
          handler(this: ServerPlugin, { query }: ExtraRouteInput, ctx: ServerCtx) {
            requireSession(ctx.state);
            const raw: Record<string, string> = {};
            for (const key of ["iusuario", "accion", "desde", "hasta", "limit", "offset"]) {
              const v = query.get(key);
              if (v != null && v !== "") raw[key] = v;
            }
            const parsed = ZAuditQuery.safeParse(raw);
            if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Filtro inválido");
            return this["events"](parsed.data);
          },
          action: {
            /** Eventos de auditoría filtrables por usuario, acción y rango de fechas (lo mismo que `GET usuarios/events`). */
            fn: async function events(this: ServerPlugin, query: AuditQuery): Promise<AuditEventInfo[]> {
              const where = whereOfEvents(query);
              const rows = await this.controllers["eventos"]!.select({ where: where as Where, orderBy: ["-creado"], limit: query.limit ?? 100, offset: query.offset ?? 0 });
              return eventsOf(rows as FilaEvento[]);
            },
          },
        },
      },
    },
  },
  irregularPaths: {
    jwks: {
      /** Llave pública para verificar tokens ES256 (vacío con HS384). */
      async handler(this: ServerPlugin) {
        if (state(this).alg !== "ES256") return { keys: [] };
        const pub = await crypto.subtle.exportKey("jwk", (await es256Keys(this)).publicKey);
        return { keys: [{ ...pub, kid: cfg(this).jwt?.kid, alg: "ES256", use: "sig" }] };
      },
    },
  },
  security: {
    /** `Authorization: Bearer <token>` (o, sin cabecera, la cookie `cfg.cookie`) → sesión `{ id, claims }`; sin ninguno → `null`; token inválido → 401. */
    async extract(this: ServerPlugin, req: Request): Promise<SessionInfo | null> {
      const header = req.headers.get("authorization");
      const ofCookie = header ? null : tokenFromCookie(req, state(this).cookie);
      if (!header && !ofCookie) return null;
      const token = header ? tokenFromHeader(req) : ofCookie;
      if (!token) throw new HttpError(401, "Token inválido: se espera `Authorization: Bearer <token>`");
      try {
        return await this["verify"](token);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // "Sesión cerrada", "Usuario inactivo", "Token vencido": se relanzan tal cual; sólo un token no verificable prueba emisores externos
        if (!msg.startsWith("Token inválido") || !state(this).trustedIssuers.length) throw e;
      }
      const ext = await verifyExternal(this, token);
      if (ext) return ext;
      throw new HttpError(401, "Token inválido o no verificable");
    },
  },
  /** Estado derivado de la configuración, una sola vez. */
  setup(this: ServerPlugin) {
    const c = cfg(this);
    if (c.secret.length < 32) throw new Error("identity: secret debe tener al menos 32 caracteres");
    Object.assign(this.state, stateDe(c));
    // los overrides de acciones corren con `this` = el controller: le damos acceso al plugin
    for (const ctrl of this.list) (ctrl as unknown as Record<string, unknown>)["plugin"] = this;
  },
  /** Crea el usuario administrador si no existe. */
  async seed(this: ServerPlugin) {
    const admin = cfg(this).admin;
    const users = this.controllers["usuarios"]!;
    if (!admin || await users.get({ iusuario: admin.usuario })) return;
    await users.post({ iusuario: admin.usuario, nombre: admin.nombre ?? admin.usuario, password: admin.password });
  },
  /** Las operaciones EN PROCESO del plugin (las que NO cuelgan de una url): quedan como métodos del plugin. */
  enProceso: {
    /** Verifica un token (firma, vigencia, sesión no revocada, usuario activo) y devuelve la sesión. Es lo que usa la puerta `extract`. */
    async verify(this: ServerPlugin, token: string): Promise<SessionInfo> {
      const claims = await verifyToken(this, token);
      const sessions = this.controllers["sesiones"]!;
      const session = await sessions.get({ jti: claims.jti });
      if (!session || session.brevocado || session.iusuario !== claims.sub) throw new HttpError(401, "Sesión cerrada o inexistente");
      const [u] = await this.controllers["usuarios"]!.select({ fields: ["iusuario", "bactivo"], where: { iusuario: claims.sub } });
      if (!u || u.bactivo === false) throw new HttpError(401, "Usuario inactivo");
      // refresco del último acceso con throttle (una escritura por minuto y sesión)
      if (touchesRefresh(session.ultimo_acceso, Date.now())) await sessions.put({ jti: claims.jti, ultimo_acceso: new Date() });
      return { id: claims.sub, claims: { ...claims } };
    },
  },
}) as ServerPluginDef;
