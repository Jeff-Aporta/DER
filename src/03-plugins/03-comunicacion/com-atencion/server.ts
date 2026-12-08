/**
 * server.ts (plugin de atención) — SÓLO cableado: el `ServerPluginDef` (los handlers de las rutas), los índices de las
 * entidades, `setup` con los verbos y la semilla. La lógica vive en `lu.ts`; el JSON transversal, en `index.ts`.
 *
 * ```ts
 * const at = crearAtencion({ db, cfg: { canales: [{ iempresa: "acme", canal: "whatsapp", icuenta: "1522115", nombre: "Soporte" }] }, services: { contexto, entregar } });
 * await at.seed();
 * const { chat, mensaje, modo } = await at.registrarEntrante({ canal: "whatsapp", icuenta: "1522115", cliente: { iexterno: "57300…" }, mensaje: { iexterno: "wamid.1", texto: "Hola" } });
 * await at.proponer("acme", { ichat: chat!.id, texto: "¡Hola! ¿En qué te ayudo?" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { atencionPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { borradores, calificarAtencion, canalDe, cfgDeAtencion, chats, enviar, mensajes, proponer, registrarCanal, registrarEntrante, registrarSaliente, resolverBorrador, setModo, vistaCalificacion, entrenamientos } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/lu.ts";
import { type AlmacenAtencion, type AtencionServicios, type Borrador, type CalificacionAtencion, type CalificarAtencionInput, CAPACIDADES, type ChatAtencion, type ControladorAtencion, type Entrenamiento, type EnviarAtencionInput, type MensajeAtencion, type ModoInput, type ResolverBorradorInput, SIN_INCLUDE_ATENCION, type VerbosAtencion, type VistaCalificacion, ZAtencionConfig, MCP_ATENCION } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/lu.ts";

/** El controlador de una entidad con el CONTRATO que usa la lógica (filas planas, sin relaciones). */
function controladorDe(p: ServerPlugin, entidad: string): ControladorAtencion {
  const c = ctrl(p, entidad);
  return {
    get: async (clave) => {
      const r = await c.get(c.pojo(clave), SIN_INCLUDE_ATENCION);
      return r ? fila(r) : null;
    },
    post: async (f) => fila(await c.post(c.pojo(f))),
    put: async (f) => {
      const r = await c.put(c.pojo(f));
      return r ? fila(r) : null;
    },
    delete: async (clave) => {
      const r = await c.delete(c.pojo(clave));
      return r ? fila(r) : null;
    },
    query: async (consulta) => (await c.query(consulta, SIN_INCLUDE_ATENCION)).map((f) => fila(f)),
  };
}

/** El almacén que la lógica usa: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
function almacenDe(p: ServerPlugin): AlmacenAtencion {
  const controllers: Record<string, ControladorAtencion> = {};
  for (const entidad of Object.keys(p.controllers)) controllers[entidad] = controladorDe(p, entidad);
  return { controllers, state: p.state, cfg: p.cfg, services: p.services as AtencionServicios | undefined };
}

/** La sesión HTTP resuelta por el consumidor; sin `services.contexto` las rutas protegidas no pueden decidir la empresa. */
function contextoDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string }> {
  const f = (p.services as AtencionServicios | undefined)?.contexto;
  if (!f) throw new Error("El plugin atencion necesita el servicio `contexto` (sesión → { iusuario, iempresa })");
  return Promise.resolve(f(i.request, ctx.session)).then((c) => ({ iusuario: String(c.iusuario ?? ""), iempresa: String(c.iempresa ?? "") }));
}

/** El límite de la query (`limite`), con su valor por defecto. */
function lim(i: ExtraRouteInput, def: number): number {
  return Number(i.query.get("limite") ?? def) || def;
}

/** JSON del server de atención: `atencionPlugin` + handlers + verbos + seed. */
export const atencionServer: ServerPluginDef = Obj.insert(atencionPlugin, {
  mcp: MCP_ATENCION,
  cfg: ZAtencionConfig,
  entities: {
    canales: { indexes: [{ columns: ["canal", "icuenta"], unique, name: "ux_com_atencion_canales_cuenta" }] },
    clientes: { indexes: [{ columns: ["icanal", "iexterno"], name: "ix_com_atencion_clientes_externo" }] },
    chats: { indexes: [{ columns: ["iempresa", "fhultimo"], name: "ix_com_atencion_chats_empresa" }, { columns: ["icliente"], name: "ix_com_atencion_chats_cliente" }] },
    mensajes: { indexes: [{ columns: ["ichat", "id"], name: "ix_com_atencion_mensajes_chat" }, { columns: ["iempresa", "iexterno"], name: "ix_com_atencion_mensajes_externo" }] },
    borradores: { indexes: [{ columns: ["iempresa", "ichat", "estado"], name: "ix_com_atencion_borradores_chat" }] },
    calificaciones: { indexes: [{ columns: ["imensaje"], name: "ix_com_atencion_calificaciones_mensaje" }] },
  },
  irregularPaths: {
    capacidades: {
      handler() {
        return CAPACIDADES;
      },
    },
    chats: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ChatAtencion[]> {
        return chats(almacenDe(this), (await contextoDe(this, i, ctx)).iempresa, lim(i, 50));
      },
    },
    mensajes: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MensajeAtencion[]> {
        const c = await contextoDe(this, i, ctx);
        return mensajes(almacenDe(this), c.iempresa, i.query.get("ichat") ?? "", lim(i, 50), i.query.get("antes") ?? undefined);
      },
    },
    enviar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MensajeAtencion> {
        const c = await contextoDe(this, i, ctx);
        const d = i.body as EnviarAtencionInput;
        return enviar(almacenDe(this), c.iempresa, { ...d, origen: "usuario", iusuario: c.iusuario });
      },
    },
    borradores: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Borrador[]> {
        return borradores(almacenDe(this), (await contextoDe(this, i, ctx)).iempresa, i.query.get("ichat") ?? undefined);
      },
    },
    resolver: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const c = await contextoDe(this, i, ctx);
        return resolverBorrador(almacenDe(this), c.iempresa, c.iusuario, i.body as ResolverBorradorInput);
      },
    },
    modo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ actualizados: number }> {
        return setModo(almacenDe(this), (await contextoDe(this, i, ctx)).iempresa, i.body as ModoInput);
      },
    },
    entrenamientos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Entrenamiento[]> {
        return entrenamientos(almacenDe(this), (await contextoDe(this, i, ctx)).iempresa, lim(i, 50));
      },
    },
    calificacion: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<VistaCalificacion> {
        return vistaCalificacion(almacenDe(this), i.query.get("ichat") ?? "", i.query.get("codigo") ?? "");
      },
    },
    calificar: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<CalificacionAtencion> {
        return calificarAtencion(almacenDe(this), i.body as CalificarAtencionInput);
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP). */
  setup(this: ServerPlugin) {
    const v: VerbosAtencion = {
      registrarCanal: (input) => registrarCanal(almacenDe(this), input),
      canalDe: (canal, icuenta) => canalDe(almacenDe(this), canal, icuenta),
      registrarEntrante: (input) => registrarEntrante(almacenDe(this), input),
      registrarSaliente: (input) => registrarSaliente(almacenDe(this), input),
      enviar: (iempresa, input) => enviar(almacenDe(this), iempresa, input),
      proponer: (iempresa, input) => proponer(almacenDe(this), iempresa, input),
      resolverBorrador: (iempresa, iusuario, input) => resolverBorrador(almacenDe(this), iempresa, iusuario, input),
      setModo: (iempresa, input) => setModo(almacenDe(this), iempresa, input),
      chats: (iempresa, limite) => chats(almacenDe(this), iempresa, limite),
      mensajes: (iempresa, ichat, limite, antes) => mensajes(almacenDe(this), iempresa, ichat, limite, antes),
      borradores: (iempresa, ichat) => borradores(almacenDe(this), iempresa, ichat),
      entrenamientos: (iempresa, limite) => entrenamientos(almacenDe(this), iempresa, limite),
      vistaCalificacion: (ichat, codigo) => vistaCalificacion(almacenDe(this), ichat, codigo),
      calificar: (input) => calificarAtencion(almacenDe(this), input),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas) en cualquier motor y deja vinculados los canales de `cfg`. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
    for (const c of cfgDeAtencion(almacenDe(this)).canales ?? []) await registrarCanal(almacenDe(this), c);
  },
}) as ServerPluginDef;

/** `createServer(atencionServer, runtime)` con los verbos tipados (`services`: `contexto`, `entregar`, `alMensaje`). */
export function crearAtencion(runtime: ServerPluginRuntime): ServerPlugin & VerbosAtencion {
  return createServer(atencionServer, runtime) as ServerPlugin & VerbosAtencion;
}
