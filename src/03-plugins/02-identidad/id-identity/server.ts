/**
 * Plugin de identidad (server): el JSON transversal con sus particularidades inyectadas (`Obj.insert`): hash de la
 * contraseña, columna `hash` oculta, handlers de los paths de `usuarios` (y del JWKS), puerta `extract` (JWT → sesión) y
 * las operaciones en proceso (`auth.login`, `auth.verify`, `auth.logout`...), que son las mismas funciones que usan los handlers.
 *
 * Aquí NO hay lógica: el catálogo de funciones la tiene (`fns/`: las reglas puras del login, la cookie, los claims y las
 * vistas en `fns/{fechas,login,sesion,token,vistas}.ts`; el puente con el server —estado, hash, llaves ES256, firma,
 * verificación y auditoría— en `fns/servidor.ts`); este fichero CABLEA (lee la base, llama al catálogo y devuelve).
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
import { hashPassword, randomId, verifyPassword } from "@Jeff-Aporta/DER/src/03-plugins/00-common/crypto.ts";
import { deviceInfo } from "@Jeff-Aporta/DER/src/03-plugins/00-common/device.ts";
import { identity } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { motivoDeLogin, tocaRefrescar } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/login.ts";
import { claimsDe, dispositivoDe, jtiDe, resultadoDe, sesionRequerida, stateDe } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/sesion.ts";
import { bloqueoRestante, cfg, dispositivoNuevo, es256Keys, firmar, registrarEvento, registrarIntento, state, verificarToken, verifyExternal, viajeImposible, withHash } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/servidor.ts";
import { conCookie, setCookie, tokenDeCabecera, tokenDeCookie } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/token.ts";
import { eventosDe, vistasDeSesion, whereDeEventos } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/fns/vistas.ts";
import type { AuditEventInfo, AuditQuery, DeviceInfo, FilaEvento, FilaSesion, FilaUsuario, LoginResult, SessionInfoView } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";
import { CREDENCIALES_INVALIDAS, ZAuditQuery, ZIdentityConfig, ZLoginInput, ZPasswordChangeInput, MCP_IDENTIDAD } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";

/** JSON del server de identidad: `identity` + particularidades. */
export const identityServer: ServerPluginDef = Obj.insert(identity, {
  mcp: MCP_IDENTIDAD,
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
          ops: {
            /** Login en proceso (lo mismo que `POST usuarios/login`). `req` alimenta la auditoría; sin él se registra como `desconocido`. */
            async login(this: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> {
              const parsed = ZLoginInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Credenciales inválidas");
              const { usuario, password } = parsed.data;
              const st = state(this);
              const dev = req ? await deviceInfo(req, st.trustProxy) : { ...dispositivoDe(), huella: randomId(8) };
              const restante = await bloqueoRestante(this, dev, usuario);
              if (restante > 0) {
                await registrarIntento(this, "bloqueado", "bloqueo", dev, usuario);
                await registrarEvento(this, "bloqueo", dev, { iusuario: usuario, jdata: { restante } });
                throw new HttpError(429, `Demasiados intentos fallidos. Reintenta en ${restante} segundos`);
              }
              const [u] = await this.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre", "hash", "bactivo"], where: { iusuario: usuario } });
              const valido = u?.hash ? await verifyPassword(password, u.hash, st.pepper) : false;
              const motivo = motivoDeLogin(u as FilaUsuario | undefined, valido);
              if (motivo) {
                await registrarIntento(this, "fallo", motivo, dev, usuario);
                throw new HttpError(401, CREDENCIALES_INVALIDAS);
              }
              const iusuario = String(u.iusuario);
              const ahora = Date.now();
              const nuevo = await dispositivoNuevo(this, iusuario, dev);
              if (nuevo) await registrarEvento(this, "dispositivo_nuevo", dev, { iusuario, jdata: { huella: dev.huella, so: dev.so, navegador: dev.navegador } });
              if (nuevo && st.blockNewDevice) {
                await registrarIntento(this, "bloqueado", "dispositivo_nuevo", dev, usuario);
                throw new HttpError(403, "Dispositivo no reconocido. Inicia sesión desde un equipo autorizado");
              }
              if (await viajeImposible(this, iusuario, dev, ahora)) {
                await registrarEvento(this, "viaje_imposible", dev, { iusuario, jdata: { ip: dev.ip } });
                if (st.travelBlock) {
                  await registrarIntento(this, "bloqueado", "viaje_imposible", dev, usuario);
                  throw new HttpError(403, "Inicio de sesión desde una ubicación inesperada");
                }
              }
              const now = Math.floor(ahora / 1000);
              const jti = randomId();
              const exp = now + st.expiresIn;
              await this.controllers["sesiones"]!.post({ jti, iusuario, emitido: new Date(now * 1000), expira: new Date(exp * 1000), ip: dev.ip, user_agent: dev.userAgent, dispositivo: dev.dispositivo, so: dev.so, navegador: dev.navegador, huella: dev.huella, ultimo_acceso: new Date(ahora) });
              const issuer = cfg(this).issuer;
              const token = await firmar(this, claimsDe(iusuario, jti, now, exp, issuer ?? null, u.nombre ?? null));
              await registrarIntento(this, "ok", null, dev, usuario);
              await registrarEvento(this, "login", dev, { iusuario, jdata: { jti, dispositivoNuevo: nuevo } });
              return resultadoDe(token, iusuario, u.nombre ?? null, exp);
            },
            /** Verifica un token (firma, vigencia, sesión no revocada, usuario activo) y devuelve la sesión. Es lo que usa la puerta `extract`. */
            async verify(this: ServerPlugin, token: string): Promise<SessionInfo> {
              const claims = await verificarToken(this, token);
              const sesiones = this.controllers["sesiones"]!;
              const sesion = await sesiones.get({ jti: claims.jti });
              if (!sesion || sesion.brevocado || sesion.iusuario !== claims.sub) throw new HttpError(401, "Sesión cerrada o inexistente");
              const [u] = await this.controllers["usuarios"]!.select({ fields: ["iusuario", "bactivo"], where: { iusuario: claims.sub } });
              if (!u || u.bactivo === false) throw new HttpError(401, "Usuario inactivo");
              // refresco del último acceso con throttle (una escritura por minuto y sesión)
              if (tocaRefrescar(sesion.ultimo_acceso, Date.now())) await sesiones.put({ jti: claims.jti, ultimo_acceso: new Date() });
              return { id: claims.sub, claims: { ...claims } };
            },
          },
        },
        renovar: {
          async handler(this: ServerPlugin, { request }: ExtraRouteInput, ctx: ServerCtx): Promise<LoginResult | Response> {
            const result: LoginResult = await this["renovar"](sesionRequerida(ctx.state));
            return conCookie(state(this).cookie, result, request);
          },
          ops: {
            /**
             * Renueva la sesión de un token VIGENTE: misma sesión (`jti`), nueva vigencia completa (`expiresIn`, 48 h por
             * defecto) y un token nuevo. Una sesión revocada o un token vencido no se renuevan (401); `renovable: false` → 403.
             */
            async renovar(this: ServerPlugin, info: SessionInfo): Promise<LoginResult> {
              const st = state(this);
              if (!st.renovable) throw new HttpError(403, "La renovación de sesión está deshabilitada");
              const jti = jtiDe(info);
              const sesiones = this.controllers["sesiones"]!;
              const sesion = await sesiones.get({ jti });
              if (!sesion || sesion.brevocado || sesion.iusuario !== info.id) throw new HttpError(401, "Sesión cerrada o inexistente");
              const [u] = await this.controllers["usuarios"]!.select({ fields: ["iusuario", "nombre"], where: { iusuario: info.id } });
              const nombre = typeof u?.nombre === "string" ? u.nombre : null;
              const now = Math.floor(Date.now() / 1000);
              const exp = now + st.expiresIn;
              await sesiones.put({ jti, expira: new Date(exp * 1000), ultimo_acceso: new Date() });
              const issuer = cfg(this).issuer;
              const token = await firmar(this, claimsDe(info.id, jti, now, exp, issuer ?? null, nombre));
              await registrarEvento(this, "renovar", dispositivoDe(), { iusuario: info.id, jdata: { jti } });
              return resultadoDe(token, info.id, nombre, exp);
            },
          },
        },
        logout: {
          async handler(this: ServerPlugin, { request }: ExtraRouteInput, ctx: ServerCtx): Promise<Response | undefined> {
            await this["logout"](sesionRequerida(ctx.state));
            const nombre = state(this).cookie;
            if (!nombre) return undefined;
            return new Response(null, { status: 204, headers: { "set-cookie": setCookie(nombre, "", 0, request) } });
          },
          ops: {
            /** Revoca la sesión del token (lo mismo que `DELETE usuario/logout`). */
            async logout(this: ServerPlugin, info: SessionInfo): Promise<void> {
              await this.controllers["sesiones"]!.put({ jti: jtiDe(info), brevocado: true });
            },
          },
        },
        logoutAll: {
          async handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx) {
            return { revocadas: await this["logoutAll"](sesionRequerida(ctx.state), await deviceInfo(input.request, state(this).trustProxy)) };
          },
          ops: {
            /** Revoca todas las sesiones vigentes del usuario y devuelve cuántas cerró (lo mismo que `DELETE usuario/logout/all`). */
            async logoutAll(this: ServerPlugin, info: SessionInfo, dev?: DeviceInfo): Promise<number> {
              const sesiones = this.controllers["sesiones"]!;
              const vigentes = await sesiones.select({ fields: ["jti"], where: { iusuario: info.id, brevocado: false } });
              for (const s of vigentes) await sesiones.put({ jti: s.jti, brevocado: true });
              if (dev) await registrarEvento(this, "logout_all", dev, { iusuario: info.id, jdata: { revocadas: vigentes.length } });
              return vigentes.length;
            },
          },
        },
        sessions: {
          handler(this: ServerPlugin, _input: ExtraRouteInput, ctx: ServerCtx) { return this["sessions"](sesionRequerida(ctx.state)); },
          ops: {
            /** Sesiones vigentes del usuario, marcando la actual (lo mismo que `GET usuario/sessions`). */
            async sessions(this: ServerPlugin, info: SessionInfo): Promise<SessionInfoView[]> {
              const jtiActual = jtiDe(info);
              const ahora = Date.now();
              const vigentes = await this.controllers["sesiones"]!.select({ where: { iusuario: info.id, brevocado: false }, orderBy: ["-emitido"] });
              return vistasDeSesion(vigentes as FilaSesion[], jtiActual, ahora);
            },
          },
        },
        password: {
          async handler(this: ServerPlugin, { body, request }: ExtraRouteInput, ctx: ServerCtx) {
            return { revocadas: await this["changePassword"](sesionRequerida(ctx.state), body, await deviceInfo(request, state(this).trustProxy)) };
          },
          ops: {
            /** Cambia la contraseña (exige la actual, aplica la política) y revoca las demás sesiones (lo mismo que `PUT usuario/password`). */
            async changePassword(this: ServerPlugin, info: SessionInfo, input: unknown, dev?: DeviceInfo): Promise<number> {
              const parsed = ZPasswordChangeInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos inválidos");
              const { actual, nueva } = parsed.data;
              const st = state(this);
              if (nueva.length < st.minLength) throw new ValidationError(`La contraseña debe tener al menos ${st.minLength} caracteres`);
              if (actual === nueva) throw new ValidationError("La nueva contraseña debe ser distinta de la actual");
              const usuarios = this.controllers["usuarios"]!;
              const [u] = await usuarios.select({ fields: ["iusuario", "hash"], where: { iusuario: info.id } });
              if (!u?.hash || !(await verifyPassword(actual, u.hash, st.pepper))) throw new HttpError(401, "La contraseña actual no coincide");
              await usuarios.put({ iusuario: info.id, hash: await hashPassword(nueva, st.pepper, st.iterations) });
              const jtiActual = jtiDe(info);
              const sesiones = this.controllers["sesiones"]!;
              const otras = (await sesiones.select({ fields: ["jti"], where: { iusuario: info.id, brevocado: false } })).filter((s) => s.jti !== jtiActual);
              for (const s of otras) await sesiones.put({ jti: s.jti, brevocado: true });
              if (dev) await registrarEvento(this, "password", dev, { iusuario: info.id, jdata: { sesionesRevocadas: otras.length } });
              return otras.length;
            },
          },
        },
        events: {
          handler(this: ServerPlugin, { query }: ExtraRouteInput, ctx: ServerCtx) {
            sesionRequerida(ctx.state);
            const raw: Record<string, string> = {};
            for (const key of ["iusuario", "accion", "desde", "hasta", "limit", "offset"]) {
              const v = query.get(key);
              if (v != null && v !== "") raw[key] = v;
            }
            const parsed = ZAuditQuery.safeParse(raw);
            if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Filtro inválido");
            return this["events"](parsed.data);
          },
          ops: {
            /** Eventos de auditoría filtrables por usuario, acción y rango de fechas (lo mismo que `GET usuarios/events`). */
            async events(this: ServerPlugin, query: AuditQuery): Promise<AuditEventInfo[]> {
              const where = whereDeEventos(query);
              const filas = await this.controllers["eventos"]!.select({ where: where as Where, orderBy: ["-creado"], limit: query.limit ?? 100, offset: query.offset ?? 0 });
              return eventosDe(filas as FilaEvento[]);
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
      const deCookie = header ? null : tokenDeCookie(req, state(this).cookie);
      if (!header && !deCookie) return null;
      const token = header ? tokenDeCabecera(req) : deCookie;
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
    const usuarios = this.controllers["usuarios"]!;
    if (!admin || await usuarios.get({ iusuario: admin.usuario })) return;
    await usuarios.post({ iusuario: admin.usuario, nombre: admin.nombre ?? admin.usuario, password: admin.password });
  },
}) as ServerPluginDef;
