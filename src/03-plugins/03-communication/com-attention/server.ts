/**
 * server.ts (plugin de atención) — SÓLO cableado: el `ServerPluginDef` (los handlers de las rutas), los índices de las
 * entidades, `setup` con los verbos y la semilla. La lógica vive en `fns/logic.ts`; el JSON transversal, en `index.ts`.
 *
 * ```ts
 * const at = createAttention({ db, cfg: { canales: [{ iempresa: "acme", canal: "whatsapp", icuenta: "1522115", nombre: "Soporte" }] }, services: { contexto, entregar } });
 * await at.seed();
 * const { chat, mensaje, modo } = await at.registrarEntrante({ canal: "whatsapp", icuenta: "1522115", cliente: { iexterno: "57300…" }, mensaje: { iexterno: "wamid.1", texto: "Hola" } });
 * await at.proponer("acme", { ichat: chat!.id, texto: "¡Hola! ¿En qué te ayudo?" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { RENOMBRES_ATENCION } from "./schemas.ts";
import type { AttentionVerbs } from "./schemas.ts";
import { attentionPlugin } from "./client.ts";
import { attentionStore, attentionContext, attentionLimit } from "./fns/context.ts";
import { borradores, rateAttention, canalDe, attentionConfig, chats, enviar, mensajes, proponer, registrarCanal, registrarEntrante, registrarSaliente, resolverBorrador, setModo, ratingView, entrenamientos } from "./fns/logic.ts";
import type { Borrador, AttentionRating, RateAttentionInput, AttentionChat, Entrenamiento, SendAttentionInput, AttentionMessage, ModoInput, ResolverBorradorInput, RatingView } from "./schemas.ts";
import { CAPACIDADES, MCP_ATENCION, ZAttentionConfig } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/logic.ts";
export { createAttention } from "./fns/factory.ts";

/** JSON del server de atención: `attentionPlugin` + handlers + verbos + seed. */
export const attentionServer: ServerPluginDef = Obj.insert(attentionPlugin, {
  renombres: RENOMBRES_ATENCION,
  mcp: MCP_ATENCION,
  cfg: ZAttentionConfig,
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
      handler() { return CAPACIDADES; },
    },
    chats: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AttentionChat[]> {
        return chats(attentionStore(this), (await attentionContext(this, i, ctx)).iempresa, attentionLimit(i));
      },
    },
    mensajes: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AttentionMessage[]> {
        const c = await attentionContext(this, i, ctx);
        return mensajes(attentionStore(this), c.iempresa, i.query.get("ichat") ?? "", attentionLimit(i), i.query.get("antes") ?? undefined);
      },
    },
    enviar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AttentionMessage> {
        const c = await attentionContext(this, i, ctx);
        const d = i.body as SendAttentionInput;
        return enviar(attentionStore(this), c.iempresa, { ...d, origen: "usuario", iusuario: c.iusuario });
      },
    },
    borradores: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Borrador[]> {
        return borradores(attentionStore(this), (await attentionContext(this, i, ctx)).iempresa, i.query.get("ichat") ?? undefined);
      },
    },
    resolver: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const c = await attentionContext(this, i, ctx);
        return resolverBorrador(attentionStore(this), c.iempresa, c.iusuario, i.body as ResolverBorradorInput);
      },
    },
    modo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ actualizados: number }> {
        return setModo(attentionStore(this), (await attentionContext(this, i, ctx)).iempresa, i.body as ModoInput);
      },
    },
    entrenamientos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Entrenamiento[]> {
        return entrenamientos(attentionStore(this), (await attentionContext(this, i, ctx)).iempresa, attentionLimit(i));
      },
    },
    calificacion: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<RatingView> {
        return ratingView(attentionStore(this), i.query.get("ichat") ?? "", i.query.get("codigo") ?? "");
      },
    },
    calificar: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<AttentionRating> {
        return rateAttention(attentionStore(this), i.body as RateAttentionInput);
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP). */
  setup(this: ServerPlugin) {
    const v: AttentionVerbs = {
      registrarCanal: (input) => registrarCanal(attentionStore(this), input),
      canalDe: (canal, icuenta) => canalDe(attentionStore(this), canal, icuenta),
      registrarEntrante: (input) => registrarEntrante(attentionStore(this), input),
      registrarSaliente: (input) => registrarSaliente(attentionStore(this), input),
      enviar: (iempresa, input) => enviar(attentionStore(this), iempresa, input),
      proponer: (iempresa, input) => proponer(attentionStore(this), iempresa, input),
      resolverBorrador: (iempresa, iusuario, input) => resolverBorrador(attentionStore(this), iempresa, iusuario, input),
      setModo: (iempresa, input) => setModo(attentionStore(this), iempresa, input),
      chats: (iempresa, limite) => chats(attentionStore(this), iempresa, limite),
      mensajes: (iempresa, ichat, limite, antes) => mensajes(attentionStore(this), iempresa, ichat, limite, antes),
      borradores: (iempresa, ichat) => borradores(attentionStore(this), iempresa, ichat),
      entrenamientos: (iempresa, limite) => entrenamientos(attentionStore(this), iempresa, limite),
      ratingView: (ichat, codigo) => ratingView(attentionStore(this), ichat, codigo),
      calificar: (input) => rateAttention(attentionStore(this), input),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas) en cualquier motor y deja vinculados los canales de `cfg`. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
    for (const c of attentionConfig(attentionStore(this)).canales ?? []) await registrarCanal(attentionStore(this), c);
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `attentionServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const atencionServer = attentionServer;
