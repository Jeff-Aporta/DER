/**
 * server.ts (plugin de atención) — SÓLO cableado: el `ServerPluginDef` (los handlers de las rutas), los índices de las
 * entidades, `setup` con los verbos y la semilla. La lógica vive en `fns/logica.ts`; el JSON transversal, en `index.ts`.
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
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { RENOMBRES_ATENCION } from "./schemas.ts";
import type { VerbosAtencion } from "./schemas.ts";
import { atencionPlugin } from "./client.ts";
import { almacenDeAtencion, contextoDeAtencion, limiteDeAtencion } from "./fns/contexto.ts";
import { calificarAtencion, canalDe, cfgDeAtencion, chats, enviar, mensajes, proponer, propuestas, registrarCanal, registrarEntrante, registrarSaliente, resolverPropuesta, setModo, vistaCalificacion, entrenamientos } from "./fns/logica.ts";
import { advanceStatus, chatWindows, cleanupTasks, markInterrupted, purgeFailed, retryOutgoing, setSentTime } from "./fns/salientes.ts";
import type { MensajeAtencion } from "./contrato/index.ts";
import { CAPACIDADES } from "./contrato/index.ts";
import { ensureCascade, migrateMessages } from "./fns/migracion.ts";
import type { CalificacionAtencion, CalificarAtencionInput, ChatAtencion, Entrenamiento, EnviarAtencionInput, ModoInput, ReintentarInput, ReintentoResultado, ResolverPropuestaInput, ResolverResultado, VentanaChat, VistaCalificacion } from "./schemas.ts";
import { INCLUYE_MENSAJE, LIMITE_ATENCION_MAXIMO, MCP_ATENCION, ZAtencionConfig } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/logica.ts";
export { crearAtencion } from "./fns/fabrica.ts";

/** JSON del server de atención: `atencionPlugin` + handlers + verbos + seed. */
export const atencionServer: ServerPluginDef = Obj.insert(atencionPlugin, {
  renombres: RENOMBRES_ATENCION,
  mcp: MCP_ATENCION,
  cfg: ZAtencionConfig,
  entities: {
    canales: { indexes: [{ columns: ["canal", "icuenta"], unique, name: "ux_com_atencion_canales_cuenta" }] },
    clientes: { indexes: [{ columns: ["icanal", "iexterno"], name: "ix_com_atencion_clientes_externo" }] },
    chats: { indexes: [{ columns: ["iempresa", "fhultimo"], name: "ix_com_atencion_chats_empresa" }, { columns: ["icliente"], name: "ix_com_atencion_chats_cliente" }] },
    mensajes: {
      indexes: [{ columns: ["ichat", "id"], name: "ix_com_atencion_mensajes_chat" }, { columns: ["direccion", "estado", "id"], name: "ix_com_atencion_mensajes_estado" }],
      computed: { hora: "coalesce({fhenvio}, {fhcre})" },
      /** El mensaje y lo que lleva se escriben y se borran juntos. */
      setPropagation: () => INCLUYE_MENSAJE,
    },
    opciones: { indexes: [{ columns: ["irespuesta"], name: "ix_com_atencion_mensaje_opciones_respuesta" }] },
    cobros: { indexes: [{ columns: ["ipedido"], name: "ix_com_atencion_mensaje_cobro_pedido" }] },
    archivos: { indexes: [{ columns: ["iarchivo"], name: "ix_com_atencion_mensaje_archivos_archivo" }] },
    reacciones: { indexes: [{ columns: ["idestino"], name: "ix_com_atencion_mensaje_reaccion_destino" }] },
    entregas: { indexes: [{ columns: ["iempresa", "iexterno"], name: "ix_com_atencion_mensaje_entregas_externo" }] },
    textos: { indexes: [{ columns: ["imensaje", "clase"], name: "ix_com_atencion_mensaje_textos_mensaje" }, { columns: ["proximo"], name: "ix_com_atencion_mensaje_textos_proximo" }] },
    calificaciones: { indexes: [{ columns: ["imensaje"], name: "ix_com_atencion_calificaciones_mensaje" }] },
  },
  irregularPaths: {
    capacidades: {
      handler() { return CAPACIDADES; },
    },
    chats: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ChatAtencion[]> {
        return chats(almacenDeAtencion(this), (await contextoDeAtencion(this, i, ctx)).iempresa, limiteDeAtencion(i));
      },
    },
    mensajes: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MensajeAtencion[]> {
        const c = await contextoDeAtencion(this, i, ctx);
        return mensajes(almacenDeAtencion(this), c.iempresa, i.query.get("ichat") ?? "", limiteDeAtencion(i), i.query.get("antes") ?? undefined);
      },
    },
    enviar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MensajeAtencion> {
        const c = await contextoDeAtencion(this, i, ctx);
        const d = i.body as EnviarAtencionInput;
        return enviar(almacenDeAtencion(this), c.iempresa, { ...d, origen: "usuario", iusuario: c.iusuario });
      },
    },
    ventanas: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<VentanaChat[]> {
        const ids = (i.query.get("ichats") ?? "").split(",").filter(Boolean).slice(0, LIMITE_ATENCION_MAXIMO);
        return [...(await chatWindows(this, ids, Date.now(), (await contextoDeAtencion(this, i, ctx)).iempresa)).values()];
      },
    },
    reintentar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReintentoResultado> {
        const c = await contextoDeAtencion(this, i, ctx);
        return retryOutgoing(this, c.iempresa, c.iusuario, i.body as ReintentarInput);
      },
    },
    propuestas: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MensajeAtencion[]> {
        return propuestas(almacenDeAtencion(this), (await contextoDeAtencion(this, i, ctx)).iempresa, i.query.get("ichat") ?? undefined);
      },
    },
    resolver: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResolverResultado> {
        const c = await contextoDeAtencion(this, i, ctx);
        return resolverPropuesta(almacenDeAtencion(this), c.iempresa, c.iusuario, i.body as ResolverPropuestaInput);
      },
    },
    modo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ actualizados: number }> {
        return setModo(almacenDeAtencion(this), (await contextoDeAtencion(this, i, ctx)).iempresa, i.body as ModoInput);
      },
    },
    entrenamientos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Entrenamiento[]> {
        return entrenamientos(almacenDeAtencion(this), (await contextoDeAtencion(this, i, ctx)).iempresa, limiteDeAtencion(i));
      },
    },
    calificacion: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<VistaCalificacion> {
        return vistaCalificacion(almacenDeAtencion(this), i.query.get("ichat") ?? "", i.query.get("codigo") ?? "");
      },
    },
    calificar: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<CalificacionAtencion> {
        return calificarAtencion(almacenDeAtencion(this), i.body as CalificarAtencionInput);
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP). */
  setup(this: ServerPlugin) {
    const v: VerbosAtencion = {
      registrarCanal: (input) => registrarCanal(almacenDeAtencion(this), input),
      canalDe: (canal, icuenta) => canalDe(almacenDeAtencion(this), canal, icuenta),
      registrarEntrante: (input) => registrarEntrante(almacenDeAtencion(this), input),
      registrarSaliente: (input) => registrarSaliente(almacenDeAtencion(this), input),
      enviar: (iempresa, input) => enviar(almacenDeAtencion(this), iempresa, input),
      proponer: (iempresa, input) => proponer(almacenDeAtencion(this), iempresa, input),
      resolverPropuesta: (iempresa, iusuario, input) => resolverPropuesta(almacenDeAtencion(this), iempresa, iusuario, input),
      setModo: (iempresa, input) => setModo(almacenDeAtencion(this), iempresa, input),
      chats: (iempresa, limite) => chats(almacenDeAtencion(this), iempresa, limite),
      mensajes: (iempresa, ichat, limite, antes) => mensajes(almacenDeAtencion(this), iempresa, ichat, limite, antes),
      propuestas: (iempresa, ichat) => propuestas(almacenDeAtencion(this), iempresa, ichat),
      entrenamientos: (iempresa, limite) => entrenamientos(almacenDeAtencion(this), iempresa, limite),
      vistaCalificacion: (ichat, codigo) => vistaCalificacion(almacenDeAtencion(this), ichat, codigo),
      calificar: (input) => calificarAtencion(almacenDeAtencion(this), input),
      reintentar: (iempresa, iusuario, input, ahoraMs) => retryOutgoing(this, iempresa, iusuario, input, ahoraMs),
      ventanas: async (iempresa, ichats, ahoraMs) => [...(await chatWindows(this, ichats, ahoraMs, iempresa)).values()],
      avanzarEstado: (id, estado, extra) => advanceStatus(this, id, estado, extra),
      fijarHora: (id, fh) => setSentTime(this, id, fh),
      marcarInterrumpidos: (opciones) => markInterrupted(this, opciones),
      depurarFallidos: (opciones) => purgeFailed(this, opciones),
      tareas: () => cleanupTasks(this),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas) en cualquier motor y deja vinculados los canales de `cfg`. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
    await migrateMessages(this);
    await ensureCascade(this);
    for (const c of cfgDeAtencion(almacenDeAtencion(this)).canales ?? []) await registrarCanal(almacenDeAtencion(this), c);
  },
}) as ServerPluginDef;
