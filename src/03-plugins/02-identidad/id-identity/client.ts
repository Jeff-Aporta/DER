/**
 * Plugin de identidad: el JSON TRANSVERSAL (lo que comparten client y server). Entidades (usuario, sesión, intento, evento)
 * con su schema JSON, `exposed`/`administrable` explícitos y, en `usuarios`, los `paths` de las acciones de sesión
 * (login, logout, sessions, password, events) con sus acciones de cliente. El único path sin entidad es el JWKS.
 * El server lo reusa tal cual con sus particularidades inyectadas (`identity/server.ts`). Dependencias: sólo `zod`.
 *
 * ```ts
 * const auth = createClient(identity, { baseUrl: "/api" });
 * await auth.login({ usuario: "ana", password: "..." });            // POST usuarios/login; guarda el token y la sesión singleton
 * const productos = new ClientController(ProductoEntity, { baseUrl: "/api", headers: auth.headers });
 * const u = auth.controllers.usuarios.pojo({ iusuario: "beto" });   // pojos siempre indirectos
 * await auth.logout();                                              // DELETE usuario/logout
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import { administrable, autoincrement, exposed, listar, nonNullable, pk, security, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { AuditEventInfo, AuditQuery, LoginInput, LoginResult, OtpSolicitarInput, OtpSolicitarResult, OtpVerificarInput, SessionInfoView } from "./schemas.ts";
import { ZAuditQuery, ZLoginInput, ZOtpSolicitarInput, ZOtpVerificarInput, ZPasswordChangeInput } from "./schemas.ts";
import { cerrarSesion } from "./fns/cliente.ts";

export * from "./schemas.ts";

/**
 * JSON transversal de identidad. Tablas `identity_*`. La contraseña llega en `password` (virtual, nunca se guarda) y se
 * persiste sólo su hash (`hash`, oculto en el server). `usuarios` es la única entidad expuesta y administrable; sesiones,
 * intentos y eventos sólo se leen por los paths de sesión.
 */
export const identity: PluginDef = {
  name: "identity",
  description: "Quién es quién: usuarios, contraseñas, inicio de sesión y sesiones con JWT, con auditoría de intentos y eventos y endurecimiento opcional del login (bloqueo por fallos, dispositivo nuevo, cambio de IP).",
  groups: {
    cuentas: { name: "Cuentas", description: "El usuario y sus credenciales: lo único que se administra por CRUD." },
    auditoria: { name: "Sesiones y auditoría", description: "Las sesiones vigentes, los intentos de login y los eventos de seguridad; solo se leen por los paths de sesión." },
  },
  singular: "usuario",
  plural: "usuarios",
  entities: {
    usuarios: {
      singular: "@singular",
      plural: "@plural",
      table: "id_usuarios",
      description: "La persona o cuenta que inicia sesión; guarda su hash de contraseña y se administra por CRUD (la contraseña llega en un campo virtual y nunca se guarda).",
      groups: ["cuentas"],
      exposed,
      administrable,
      schema: {
        description: "Tabla `id_usuarios`: una fila por cuenta, con su hash de contraseña y su estado.",
        columns: {
          iusuario: { type: "string", pk, length: 120, listar, description: "Identificador del usuario (el nombre de usuario con que inicia sesión); es la llave primaria y viaja como `sub` del JWT." },
          nombre: { type: "string", length: 200, listar, description: "Nombre para mostrar de la persona." },
          email: { type: "string", length: 200, listar, description: "Correo electrónico del usuario." },
          telefono: { type: "string", length: 20, listar, description: "Número de teléfono en E.164 de la persona; es lo que permite entrar con un código de un solo uso por WhatsApp." },
          bactivo: { type: "bool", default: true, listar, description: "Si la cuenta está activa; una cuenta inactiva no puede iniciar sesión ni usar tokens ya emitidos." },
          jdata: { type: "json", description: "JSON libre con datos adicionales del usuario definidos por la app." },
          creado: { type: "datetime", description: "Fecha y hora en que se creó la cuenta." },
          hash: { type: "string", length: 300, description: "Hash PBKDF2-SHA256 de la contraseña (formato `pbkdf2-sha256$iteraciones$sal$hash`); columna oculta que nunca se devuelve ni se consulta." },
          password: { type: "string", virtual, description: "Contraseña en claro que se recibe al crear o cambiar el usuario (mínimo 8 caracteres); es virtual: nunca se guarda ni se devuelve." },
        },
      },
      security,
      hooks: {
        prePost(u) {
          if (!u.password) return "Falta la contraseña";
          return u.password.length < 8 ? "La contraseña debe tener al menos 8 caracteres" : null;
        },
        prePut(u) { return u.password != null && u.password.length < 8 ? "La contraseña debe tener al menos 8 caracteres" : null; }
      },
      /** Acciones de sesión: sobre la colección (`usuarios/…`) las que aún no conocen al usuario; sobre el singular sin pks (`usuario/…`) las del usuario de la sesión. */
      paths: {
        login: {
          description: "Inicia sesión con usuario y contraseña; valida los datos, responde con el token JWT, su vigencia y el usuario (401 si son inválidos, 429 si hay bloqueo por intentos).",
          method: "POST",
          path: "login",
          prefix: "plural",
          zod: ZLoginInput,
          action: {
            /** `POST usuarios/login`: valida en el cliente (mismo Zod que el server), guarda el token y deja la sesión singleton. */
            fn: async function login(this: ClientPlugin, input: LoginInput): Promise<LoginResult> {
              const result = await this.call<LoginResult>("login", input);
              this.setToken(result.token);
              registry.session = { id: result.usuario.iusuario, nombre: result.usuario.nombre, expira: result.expira };
              return result;
            },
          },
        },
        renovar: {
          description: "Con un token vigente emite otro de la misma sesión con la vigencia completa; falla si el token venció, fue revocado o la sesión no es renovable.",
          method: "POST",
          path: "renovar",
          prefix: "singular",
          security: "protected",
          action: {
            /** `POST usuario/renovar`: con un token vigente, emite otro de la misma sesión con la vigencia completa (48 h por defecto) y lo guarda. */
            fn: async function renovar(this: ClientPlugin): Promise<LoginResult> {
              const result = await this.call<LoginResult>("renovar");
              this.setToken(result.token);
              registry.session = { id: result.usuario.iusuario, nombre: result.usuario.nombre, expira: result.expira };
              return result;
            },
          },
        },
        logout: {
          description: "Cierra la sesión del token actual: la revoca en el servidor y el cliente olvida el token.",
          method: "DELETE",
          path: "logout",
          prefix: "singular",
          security: "protected",
          returns: "void",
          action: {
            /** `DELETE usuario/logout`: revoca la sesión en el server y olvida el token (aunque ya estuviera vencido). */
            fn: async function logout(this: ClientPlugin): Promise<void> {
              try {
                if (this.token) await this.call("logout");
              } finally {
                cerrarSesion(this);
              }
            },
          },
        },
        logoutAll: {
          description: "Cierra la cuenta en todos los dispositivos: revoca todas las sesiones del usuario y devuelve cuántas fueron.",
          method: "DELETE",
          path: "logout/all",
          prefix: "singular",
          security: "protected",
          action: {
            /** `DELETE usuario/logout/all`: cierra la cuenta en todos los dispositivos y olvida el token. Devuelve cuántas sesiones revocó. */
            fn: async function logoutAll(this: ClientPlugin): Promise<number> {
              try {
                const data = await this.call<{ revocadas?: number } | undefined>("logoutAll");
                return data?.revocadas ?? 0;
              } finally {
                cerrarSesion(this);
              }
            },
          },
        },
        sessions: {
          description: "Lista las sesiones vigentes del usuario con IP, dispositivo, sistema operativo, navegador, último acceso y cuál es la actual.",
          method: "GET",
          path: "sessions",
          prefix: "singular",
          security: "protected",
          action: {
            /** `GET usuario/sessions`: sesiones vigentes con IP, dispositivo y último acceso (marca la actual). */
            fn: function sessions(this: ClientPlugin): Promise<SessionInfoView[]> { return this.call<SessionInfoView[]>("sessions"); }
          },
        },
        password: {
          description: "Cambia la contraseña del usuario de la sesión (exige la actual y aplica la política de longitud) y revoca las demás sesiones.",
          method: "PUT",
          path: "password",
          prefix: "singular",
          security: "protected",
          zod: ZPasswordChangeInput,
          action: {
            /** `PUT usuario/password`: cambia la contraseña (exige la actual) y cierra las demás sesiones. Devuelve cuántas revocó. */
            fn: async function changePassword(this: ClientPlugin, actual: string, nueva: string): Promise<number> {
              const data = await this.call<{ revocadas?: number } | undefined>("password", { actual, nueva });
              return data?.revocadas ?? 0;
            },
            nombre: "changePassword",
          },
        },
        events: {
          description: "Consulta la auditoría de eventos, filtrable por usuario, acción y rango de fechas, con paginación.",
          method: "GET",
          path: "events",
          prefix: "plural",
          security: "protected",
          action: {
            /** `GET usuarios/events`: auditoría filtrable por usuario, acción y rango de fechas. */
            fn: function events(this: ClientPlugin, query: AuditQuery = {}): Promise<AuditEventInfo[]> {
              const parsed = ZAuditQuery.safeParse(query);
              if (!parsed.success) throw new ValidationError(zodMessage(parsed.error));
              const qs = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
              return this.call<AuditEventInfo[]>("events", qs);
            },
          },
        },
        otpSolicitar: {
          description: "Pide un código de un solo uso para el número dado y lo manda por el canal configurado (WhatsApp); devuelve hasta cuándo vive. 404 si no hay ningún usuario con ese número.",
          method: "POST",
          path: "otp",
          prefix: "plural",
          zod: ZOtpSolicitarInput,
          action: {
            /** `POST usuarios/otp`: manda el código por el canal (WhatsApp) y devuelve su vigencia. */
            fn: function otpSolicitar(this: ClientPlugin, input: OtpSolicitarInput): Promise<OtpSolicitarResult> {
              return this.call<OtpSolicitarResult>("otpSolicitar", input);
            },
          },
        },
        otpVerificar: {
          description: "Entrega el código recibido: si es correcto abre la sesión (el mismo token que el login con contraseña) y si no, cuenta el intento y avisa cuando se agotan.",
          method: "POST",
          path: "otp/verificar",
          prefix: "plural",
          zod: ZOtpVerificarInput,
          action: {
            /** `POST usuarios/otp/verificar`: con el código correcto abre la sesión y guarda el token. */
            fn: async function otpVerificar(this: ClientPlugin, input: OtpVerificarInput): Promise<LoginResult> {
              const result = await this.call<LoginResult>("otpVerificar", input);
              this.setToken(result.token);
              registry.session = { id: result.usuario.iusuario, nombre: result.usuario.nombre, expira: result.expira };
              return result;
            },
          },
        },
      },
    },
    sesiones: {
      singular: "sesion",
      plural: "sesiones",
      table: "id_sesiones",
      description: "Una sesión por token emitido (identificada por su `jti`): permite revocarla y listar los dispositivos con sesión abierta del usuario.",
      groups: ["auditoria"],
      exposed: false,
      administrable: false,
      schema: {
        description: "Tabla `id_sesiones`: una fila por token emitido, con el dispositivo y la vigencia.",
        columns: {
          jti: { type: "string", pk, length: 64, description: "Identificador único de la sesión; es el `jti` del token y la llave primaria." },
          iusuario: { type: "string", length: 120, nonNullable, description: "Usuario dueño de la sesión." },
          emitido: { type: "datetime", description: "Fecha y hora en que se emitió el token de la sesión." },
          expira: { type: "datetime", description: "Fecha y hora en que vence la sesión." },
          brevocado: { type: "bool", default: false, description: "Si la sesión fue revocada (logout, logout de todas, cambio de contraseña); una sesión revocada no valida su token." },
          ip: { type: "string", length: 64, description: "Dirección IP desde la que se abrió la sesión." },
          user_agent: { type: "string", length: 400, description: "Cabecera user-agent completa del navegador o cliente que inició sesión." },
          dispositivo: { type: "string", length: 40, description: "Tipo de dispositivo derivado del user-agent." },
          so: { type: "string", length: 60, description: "Sistema operativo derivado del user-agent." },
          navegador: { type: "string", length: 60, description: "Navegador derivado del user-agent." },
          huella: { type: "string", length: 40, description: "Huella del dispositivo: SHA-256 del user-agent, usada para detectar un equipo no visto antes." },
          ultimo_acceso: { type: "datetime", description: "Fecha y hora del último uso del token de la sesión (se actualiza como máximo una vez por minuto)." },
        },
      },
      security,
    },
    intentos: {
      singular: "intento",
      plural: "intentos",
      table: "id_intentos",
      description: "Un renglón por cada intento de inicio de sesión (correcto, fallido o bloqueado); de aquí sale el conteo de fallos que dispara el bloqueo.",
      groups: ["auditoria"],
      exposed: false,
      administrable: false,
      schema: {
        description: "Tabla `id_intentos`: una fila por intento de inicio de sesión.",
        columns: {
          iintento: { type: "int", pk, autoincrement, description: "Identificador autoincremental del intento." },
          iusuario: { type: "string", length: 120, description: "Usuario con el que se intentó iniciar sesión (puede no existir)." },
          ip: { type: "string", length: 64, description: "Dirección IP desde la que se hizo el intento." },
          user_agent: { type: "string", length: 400, description: "Cabecera user-agent completa del intento." },
          dispositivo: { type: "string", length: 40, description: "Tipo de dispositivo derivado del user-agent." },
          so: { type: "string", length: 60, description: "Sistema operativo derivado del user-agent." },
          navegador: { type: "string", length: 60, description: "Navegador derivado del user-agent." },
          resultado: { type: "string", length: 20, nonNullable, description: "Resultado del intento: `ok`, `fallo` o `bloqueado`." },
          motivo: { type: "string", length: 60, description: "Causa del resultado cuando no fue correcto: `credenciales`, `usuario_inexistente`, `usuario_inactivo`, `bloqueo`, `dispositivo_nuevo` o `viaje_imposible`." },
          creado: { type: "datetime", description: "Fecha y hora del intento." },
        },
      },
      security,
    },
    codigos: {
      singular: "codigo",
      plural: "codigos",
      table: "id_codigos",
      description: "Un renglón por cada código de un solo uso emitido: a quién se mandó, cuándo vence, cuántos intentos lleva y en qué estado está (la copia del sistema).",
      groups: ["auditoria"],
      exposed: false,
      administrable: false,
      schema: {
        description: "Tabla `id_codigos`: una fila por código emitido.",
        columns: {
          idotp: { type: "string", pk, length: 64, description: "Identificador único del código emitido." },
          telefono: { type: "string", length: 20, description: "Número en E.164 al que se envió el código." },
          iusuario: { type: "string", length: 120, description: "Usuario al que pertenece ese número." },
          estado: { type: "string", length: 20, description: "Estado del código: `pendiente`, `usado`, `agotado` o `expirado`." },
          expira: { type: "datetime", description: "Fecha y hora en que el código deja de servir." },
          intentos: { type: "int", default: 0, description: "Intentos fallidos de verificación." },
          maxIntentos: { type: "int", description: "Intentos que se permiten antes de anular el código." },
          canal: { type: "string", length: 40, description: "Canal por el que salió el código (por defecto, `whatsapp`)." },
          actor: { type: "string", length: 60, description: "Quién emitió el código (el sistema: `sistema-otp`)." },
          creado: { type: "datetime", description: "Fecha y hora en que se emitió el código." },
        },
      },
      security,
    },
    eventos: {
      singular: "evento",
      plural: "eventos",
      table: "id_eventos",
      description: "Bitácora de acciones de seguridad (login, cierre de todas las sesiones, cambio de contraseña, bloqueo, dispositivo nuevo, viaje imposible) filtrable por usuario, acción y fechas.",
      groups: ["auditoria"],
      exposed: false,
      administrable: false,
      schema: {
        description: "Tabla `id_eventos`: una fila por evento de seguridad.",
        columns: {
          ievento: { type: "string", pk, length: 64, description: "Identificador único del evento." },
          iusuario: { type: "string", length: 120, description: "Usuario al que se refiere el evento." },
          accion: { type: "string", length: 80, nonNullable, description: "Acción registrada: `login`, `logout_all`, `password`, `bloqueo`, `dispositivo_nuevo` o `viaje_imposible`." },
          entidad: { type: "string", length: 80, description: "Entidad sobre la que recayó la acción, cuando aplica." },
          entidad_id: { type: "string", length: 120, description: "Identificador del registro de esa entidad, cuando aplica." },
          ip: { type: "string", length: 64, description: "Dirección IP desde la que se originó el evento." },
          user_agent: { type: "string", length: 400, description: "Cabecera user-agent completa del cliente que originó el evento." },
          dispositivo: { type: "string", length: 40, description: "Tipo de dispositivo derivado del user-agent." },
          jdata: { type: "json", description: "JSON libre con el detalle adicional del evento." },
          creado: { type: "datetime", description: "Fecha y hora del evento." },
        },
      },
      security,
    },
  },
  /** Lo único que no pertenece a una entidad: la llave pública estándar (`/.well-known/jwks.json`). */
  irregularPaths: {
    jwks: {
      description: "Publica la llave pública del emisor en formato JWKS (ruta estándar), disponible solo cuando se firma con ES256.",
      method: "GET",
      path: ".well-known/jwks.json",
    },
  },
};
