/**
 * Plugin de identidad (server): el JSON transversal con sus particularidades inyectadas (`Obj.insert`): hash de la
 * contraseña, columna `hash` oculta, handlers de los paths de `usuarios` (y del JWKS), puerta `extract` (JWT → sesión) y
 * las operaciones en proceso (`auth.login`, `auth.verify`, `auth.logout`...), que son las mismas funciones que usan los handlers.
 *
 * Aquí NO hay lógica: el catálogo de funciones la tiene (`fns/index.ts`: las reglas puras del login, la cookie, los claims y las
 * vistas; `fns/servidor.ts`: el puente con el server —estado, hash, llaves ES256, firma, verificación y auditoría—); este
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
import { claimsDe, conCookie, setCookie, dispositivoDe, marcaDeTiempo, eventosDe, jtiDe, phoneE164, resultadoDe, sesionRequerida, stateDe, tokenDeCabecera, tokenDeCookie, tocaRefrescar, vistasDeSesion, whereDeEventos } from "./fns/index.ts";
import { openSession, cfg, es256Keys, firmar, pedirCodigo, registrarEvento, state, userByPhone, verificarCodigo, verificarToken, verifyExternal, withHash } from "./fns/servidor.ts";
import { appDePeticion, cambiaClave, creaLocal, entraConClave, entraConPassword, entraLocal, estadoDeClave, listaLocales, olvidaEquipos, poneClave, reabreClave, recuerdaEquipo, reponeLocal, tieneClaveCorta, trasWhatsapp } from "./fns/entradas.ts";
import { anulaInvitacion, buscaIdentidad, canjeaInvitacion, creaInvitacion, enlazaIdentidad, identidadesDeUsuario, sueltaIdentidad } from "./fns/identidades.ts";
import { RENOMBRES_IDENTITY } from "./schemas.ts";
import type { AuditEventInfo, AuditQuery, CanjeInput, DeviceInfo, FilaEvento, FilaSesion, Identidad, IdentidadInput, InvitacionCreada, InvitacionInput, LocalCreado, LocalInput, LoginResult, OtpSolicitarResult, SessionInfoView, UsuarioLocal } from "./schemas.ts";
import { ACTOR_OTP, DEFAULT_PHONE_FIELD, MAX_INTENTOS_OTP_DEFECTO, OTP_AGOTADO, OTP_EXPIRADO, OTP_PENDIENTE, OTP_USADO, PAIS_OTP_DEFECTO, PROPOSITO_OTP_DEFECTO, TTL_OTP_DEFECTO, ZAuditQuery, ZIdentityConfig, ZLoginInput, ZOtpSolicitarInput, ZOtpVerificarInput, ZPasswordChangeInput, MCP_IDENTIDAD } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de identidad: `identity` + particularidades. */
export const identityServer: ServerPluginDef = Obj.insert(identity, {
  renombres: RENOMBRES_IDENTITY,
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
          action: {
            /** Login en proceso (lo mismo que `POST usuarios/login`). `req` alimenta la auditoría; sin él se registra como `desconocido`. */
            fn: async function login(this: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> {
              const parsed = ZLoginInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Credenciales inválidas");
              return await entraConPassword(this, parsed.data.usuario, parsed.data.password, req);
            },
          },
        },
        renovar: {
          async handler(this: ServerPlugin, { request }: ExtraRouteInput, ctx: ServerCtx): Promise<LoginResult | Response> {
            const result: LoginResult = await this["renovar"](sesionRequerida(ctx.state));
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
          action: {
            /** Revoca la sesión del token (lo mismo que `DELETE usuario/logout`). */
            fn: async function logout(this: ServerPlugin, info: SessionInfo): Promise<void> {
              await this.controllers["sesiones"]!.put({ jti: jtiDe(info), brevocado: true });
            },
          },
        },
        logoutAll: {
          async handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx) {
            return { revocadas: await this["logoutAll"](sesionRequerida(ctx.state), await deviceInfo(input.request, state(this).trustProxy)) };
          },
          action: {
            /** Revoca todas las sesiones vigentes del usuario y devuelve cuántas cerró (lo mismo que `DELETE usuario/logout/all`). */
            fn: async function logoutAll(this: ServerPlugin, info: SessionInfo, dev?: DeviceInfo): Promise<number> {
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
          action: {
            /** Sesiones vigentes del usuario, marcando la actual (lo mismo que `GET usuario/sessions`). */
            fn: async function sessions(this: ServerPlugin, info: SessionInfo): Promise<SessionInfoView[]> {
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
          action: {
            /** Cambia la contraseña (exige la actual, aplica la política) y revoca las demás sesiones (lo mismo que `PUT usuario/password`). */
            fn: async function changePassword(this: ServerPlugin, info: SessionInfo, input: unknown, dev?: DeviceInfo): Promise<number> {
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
            nombre: "changePassword",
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
          action: {
            /** Eventos de auditoría filtrables por usuario, acción y rango de fechas (lo mismo que `GET usuarios/events`). */
            fn: async function events(this: ServerPlugin, query: AuditQuery): Promise<AuditEventInfo[]> {
              const where = whereDeEventos(query);
              const filas = await this.controllers["eventos"]!.select({ where: where as Where, orderBy: ["-creado"], limit: query.limit ?? 100, offset: query.offset ?? 0 });
              return eventosDe(filas as FilaEvento[]);
            },
          },
        },
        otpSolicitar: {
          handler(this: ServerPlugin, { body, request }: ExtraRouteInput): Promise<OtpSolicitarResult> {
            return this["otpSolicitar"](body, request);
          },
          action: {
            /**
             * Pide un código de un solo uso: lo manda el CANAL (WhatsApp) al número en E.164 y guarda la copia del
             * sistema (`id_codigos`) con su urgencia, su límite de intentos y el actor que lo emite (`sistema-otp`).
             */
            fn: async function otpSolicitar(this: ServerPlugin, input: unknown, req?: Request): Promise<OtpSolicitarResult> {
              const parsed = ZOtpSolicitarInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos inválidos");
              const otp = state(this).otp;
              if (!otp) throw new HttpError(404, "El acceso por código no está configurado");
              const telefono = phoneE164(parsed.data.telefono, otp.pais ?? PAIS_OTP_DEFECTO);
              if (!telefono) throw new HttpError(400, "Escribe un número de celular válido.");
              const user = await userByPhone(this, telefono, otp.campo ?? DEFAULT_PHONE_FIELD);
              if (!user) throw new HttpError(404, "No hay ningún usuario con ese número.");
              const ttl = otp.ttl ?? TTL_OTP_DEFECTO;
              const maxIntentos = otp.maxIntentos ?? MAX_INTENTOS_OTP_DEFECTO;
              const enviado = await pedirCodigo(this, telefono, otp.proposito ?? PROPOSITO_OTP_DEFECTO);
              const idotp = randomId();
              await this.controllers["codigos"]!.post({ idotp, telefono, iusuario: user.iusuario, estado: OTP_PENDIENTE, expira: new Date(Date.now() + ttl * 1000), intentos: 0, maxIntentos, canal: otp.canalNombre ?? "whatsapp", actor: otp.actor ?? ACTOR_OTP, creado: new Date() });
              const dev = req ? await deviceInfo(req, state(this).trustProxy) : dispositivoDe();
              await registrarEvento(this, "otp_enviado", dev, { iusuario: user.iusuario, entidad: "otp", entidadId: idotp, jdata: { telefono, expira_en: enviado.expira_en } });
              return { ok: true, enviado: true, telefono, expira_en: enviado.expira_en };
            },
          },
        },
        otpVerificar: {
          async handler(this: ServerPlugin, { body, request }: ExtraRouteInput): Promise<LoginResult | Response> {
            const result: LoginResult = await this["otpVerificar"](body, request);
            return conCookie(state(this).cookie, result, request);
          },
          action: {
            /**
             * Verifica el código: si el CANAL lo acepta, abre la sesión (el mismo token que el login con contraseña) y
             * el código queda usado; si no, cuenta el intento y, al agotarlos, anula el código (429).
             */
            fn: async function otpVerificar(this: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> {
              const parsed = ZOtpVerificarInput.safeParse(input);
              if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Datos inválidos");
              const otp = state(this).otp;
              if (!otp) throw new HttpError(404, "El acceso por código no está configurado");
              const telefono = phoneE164(parsed.data.telefono, otp.pais ?? PAIS_OTP_DEFECTO);
              if (!telefono) throw new HttpError(400, "Escribe un número de celular válido.");
              const otps = this.controllers["codigos"]!;
              const [fila] = await otps.select({ fields: ["idotp", "telefono", "iusuario", "estado", "expira", "intentos", "maxIntentos"], where: { telefono }, orderBy: ["-creado"], limit: 1 });
              if (!fila) throw new HttpError(401, "No hay ningún código vivo para ese número.");
              if (fila.estado === OTP_USADO) throw new HttpError(401, "Ese código ya se usó.");
              if (fila.estado === OTP_AGOTADO) throw new HttpError(429, "Se agotaron los intentos de este código.");
              const expira = marcaDeTiempo(fila.expira);
              if (expira > 0 && expira < Date.now()) {
                await otps.put({ idotp: fila.idotp, estado: OTP_EXPIRADO });
                throw new HttpError(401, "El código expiró.");
              }
              const intentos = Number(fila.intentos ?? 0);
              const maxIntentos = Number(fila.maxIntentos ?? MAX_INTENTOS_OTP_DEFECTO);
              if (intentos >= maxIntentos) {
                await otps.put({ idotp: fila.idotp, estado: OTP_AGOTADO });
                throw new HttpError(429, "Se agotaron los intentos de este código.");
              }
              const dev = req ? await deviceInfo(req, state(this).trustProxy) : dispositivoDe();
              const r = await verificarCodigo(this, telefono, parsed.data.codigo, otp.proposito ?? PROPOSITO_OTP_DEFECTO);
              const iusuario = fila.iusuario ?? "";
              if (!r.ok) {
                const nuevos = intentos + 1;
                const agotado = nuevos >= maxIntentos;
                await otps.put({ idotp: fila.idotp, intentos: nuevos, estado: agotado ? OTP_AGOTADO : OTP_PENDIENTE });
                await registrarEvento(this, "otp_fallido", dev, { iusuario, entidad: "otp", entidadId: fila.idotp, jdata: { motivo: r.motivo, intentos: nuevos } });
                throw new HttpError(agotado ? 429 : 401, agotado ? "Se agotaron los intentos de este código." : r.motivo);
              }
              if (!iusuario) throw new HttpError(401, "Ese código no pertenece a ningún usuario.");
              await otps.put({ idotp: fila.idotp, intentos: intentos + 1, estado: OTP_USADO });
              await registrarEvento(this, "otp_verificado", dev, { iusuario, entidad: "otp", entidadId: fila.idotp });
              const extra = await trasWhatsapp(this, iusuario);
              return { ...await openSession(this, iusuario, dev, "otp"), ...extra };
            },
          },
        },
        loginClave: {
          async handler(this: ServerPlugin, { body, request }: ExtraRouteInput): Promise<LoginResult | Response> {
            const result: LoginResult = await this["loginClave"](body, request);
            return conCookie(state(this).cookie, result, request);
          },
          action: {
            /** Entra con la clave corta (lo mismo que `POST usuarios/login/clave`). */
            fn: function loginClave(this: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> { return entraConClave(this, input, req); },
          },
        },
        loginLocal: {
          async handler(this: ServerPlugin, { body, request }: ExtraRouteInput): Promise<LoginResult | Response> {
            const result: LoginResult = await this["loginLocal"](body, request);
            return conCookie(state(this).cookie, result, request);
          },
          action: {
            /** Entra con el apodo y la contraseña de una app (lo mismo que `POST usuarios/login/local`). */
            fn: function loginLocal(this: ServerPlugin, input: unknown, req?: Request): Promise<LoginResult> { return entraLocal(this, input, req); },
          },
        },
        cambiarClave: {
          handler(this: ServerPlugin, { body }: ExtraRouteInput, ctx: ServerCtx): Promise<{ ok: true }> { return this["cambiarClave"](sesionRequerida(ctx.state), body); },
          action: {
            /** Pone o cambia la clave corta de la sesión (lo mismo que `PUT usuario/clave-corta`). */
            fn: function cambiarClave(this: ServerPlugin, info: SessionInfo, input: unknown): Promise<{ ok: true }> { return cambiaClave(this, info, input); },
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
        const sesion: SessionInfo = await this["verify"](token);
        const atada = sesion.claims?.["app"];
        if (atada && atada !== await appDePeticion(this, req)) throw new HttpError(401, "Esta sesión es de otra app");
        return sesion;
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
  /** Las operaciones EN PROCESO del plugin (las que NO cuelgan de una url): quedan como métodos del plugin. */
  enProceso: {
    /**
     * Abre una sesión para un usuario SIN contraseña (la usan el acceso por código y el login por enlace del
     * consumidor): es la MISMA sesión del login con contraseña (misma tabla, mismo JWT, mismos permisos). Vive en
     * proceso: no hay ningún camino HTTP que la abra.
     */
    async abrirSesion(this: ServerPlugin, iusuario: string, req?: Request, via = "enlace"): Promise<LoginResult> {
      const dev = req ? await deviceInfo(req, state(this).trustProxy) : dispositivoDe();
      return openSession(this, iusuario, dev, via);
    },
    /** Enlaza el teléfono o la referencia de un canal a una persona. */
    enlazarIdentidad(this: ServerPlugin, input: IdentidadInput): Promise<Identidad> { return enlazaIdentidad(this, input); },
    /** De quién es un valor de un canal (`null` si de nadie). */
    buscarIdentidad(this: ServerPlugin, canal: string, valor: string): Promise<Identidad | null> { return buscaIdentidad(this, canal, valor); },
    /** Las identidades de una persona. */
    identidadesDe(this: ServerPlugin, iusuario: string): Promise<Identidad[]> { return identidadesDeUsuario(this, iusuario); },
    /** Suelta una identidad de una persona. */
    soltarIdentidad(this: ServerPlugin, iusuario: string, canal: string, valor: string): Promise<boolean> { return sueltaIdentidad(this, iusuario, canal, valor); },
    /** Crea una invitación de un solo uso (48 h si no se dice otra cosa). El código se ve solo aquí. */
    crearInvitacion(this: ServerPlugin, input: InvitacionInput): Promise<InvitacionCreada> { return creaInvitacion(this, input); },
    /** Anula una invitación viva. */
    anularInvitacion(this: ServerPlugin, iinvitacion: string, por: string): Promise<boolean> { return anulaInvitacion(this, iinvitacion, por); },
    /** Canjea el código que alguien mandó por un canal: lo enlaza a la persona invitada (`null` si no vale). */
    canjearInvitacion(this: ServerPlugin, input: CanjeInput): Promise<Identidad | null> { return canjeaInvitacion(this, input); },
    /** Pone la clave corta de una persona sin pedir la actual (tras entrar por WhatsApp). */
    ponerClave(this: ServerPlugin, iusuario: string, clave: string): Promise<void> { return poneClave(this, iusuario, clave); },
    /** ¿Esta persona ya tiene clave corta? */
    tieneClave(this: ServerPlugin, iusuario: string): Promise<boolean> { return tieneClaveCorta(this, iusuario); },
    /** Los fallos, la espera y si está cerrada la clave de una persona. */
    estadoDeClave(this: ServerPlugin, iusuario: string): Promise<{ fallos: number; cerrada: boolean; espera: number }> { return estadoDeClave(this, iusuario); },
    /** Reabre la clave de quien acaba de entrar por WhatsApp. */
    reabrirClave(this: ServerPlugin, iusuario: string): Promise<void> { return reabreClave(this, iusuario); },
    /** Recuerda el equipo de quien acaba de entrar por WhatsApp: devuelve el secreto que guarda el navegador. */
    recordarEquipo(this: ServerPlugin, iusuario: string): Promise<string> { return recuerdaEquipo(this, iusuario); },
    /** Olvida los equipos de una persona y devuelve cuántos eran. */
    olvidarEquipos(this: ServerPlugin, iusuario: string): Promise<number> { return olvidaEquipos(this, iusuario); },
    /** Crea un usuario de una app con apodo. La contraseña inicial se ve solo aquí. */
    crearLocal(this: ServerPlugin, input: LocalInput): Promise<LocalCreado> { return creaLocal(this, input); },
    /** Los usuarios con apodo de una app. */
    listarLocales(this: ServerPlugin, app: string): Promise<UsuarioLocal[]> { return listaLocales(this, app); },
    /** Pone otra contraseña a un usuario de una app y cierra sus sesiones. */
    reponerLocal(this: ServerPlugin, iusuario: string, password?: string): Promise<string> { return reponeLocal(this, iusuario, password); },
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
      return { id: claims.sub, claims: { ...claims, ...(sesion.iapp ? { app: sesion.iapp } : {}) } };
    },
  },
}) as ServerPluginDef;
