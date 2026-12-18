/**
 * Plugin de tiquetes (server): el comportamiento de EL tiquete transversal de DER. Aqui NO hay logica: solo CABLEADO.
 *
 * - El CRUD lo da el core; el plugin pone los valores por defecto que el front no debe inventar: `id`, `fhcre`,
 *   `iusuario` (la sesion), `iempresa` (si el consumidor la da), `estado` (la primera columna del tablero), `tipo`,
 *   `prioridad` y `bfinalizado` (la regla de cierre). El alta es idempotente por `iexterno` (el bot puede repetirla).
 * - La regla de cierre: los estados que el consumidor declara como de cierre (`cfg.estadosCierran`) marcan
 *   `bfinalizado`; si no hay ninguno, el usuario puede marcarlo a mano.
 * - La maquina de estados es CONFIGURABLE (`cfg.transiciones`; por defecto la de fabrica).
 * - El catalogo de tipos es DECLARATIVO por empresa (`cfg.tipos` y `PUT tks/s/catalogo/{tipo}`): que tipos existen, que
 *   estados usan, cuales cierran y que campos propios lleva `datos`. Un tipo nuevo no toca codigo.
 * - Aislamiento: si la sesion trae `iempresa`, las consultas y las filas se limitan a esa empresa.
 * - El historial (alta asignacion, adopcion estado, comentario, cambios y baja) queda en `ops_tks_eventos`.
 * - La baja es logica: `DELETE` archiva (`bactivo` false) y nunca borra la fila.
 *
 * La LOGICA (las reglas del tablero, la clasificacion y las operaciones) vive en `fns/`; este fichero arma la FUENTE
 * que la logica usa (sus controllers con filas planas) y cablea los handlers, los hooks y los verbos.
 *
 * ```ts
 * const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"] } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { QuerySpec } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { findController } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import type { ComputedHelpers, ComputedSql, ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { tksPlugin } from "./client.ts";
import { ticketRating, ticketMessages } from "./fns/computed.ts";
import { RENAMES_TKS } from "./schemas.ts";
import type { AssignInput, ClassifyInput, CommentInput, DetailTk, StateChatInput, StateInput, EventTk, FlujoRow, FlujoInput, PageTks, Tk, TkChange, TkInput, TransitionInput, TipoTkRow, TipoTkInput, VerbsTks, ExpiredTk } from "./schemas.ts";
import { MCP_TKS, ZAssign, ZClassify, ZComment, ZState, ZStateChat, ZFlujoCatalogTk, ZTksConfig, ZTkChange, ZTkInput, ZTransition, ZTipoCatalogTk } from "./schemas.ts";
import { adoptTicket, applyStep, archiveTicket, assignTicket, changeStateTicket, changeTicket, catalogOfTipos, classifyTicket, commentTicket, createTicket, defineTipo, ticketDetail, stateFromChat, listTickets, ticketsOfChat, ticketsVisible, tksExpired, validateAgainstType } from "./fns/board.ts";
import { completeStepOfFlujo, defineFlujo, flujosOf } from "./fns/flows.ts";
import { MIGRACION_EVENTS, MIGRACION_TKS, MIGRACION_TIPOS, migraReportsATks } from "./fns/migration.ts";
import { ticketKeys, contextTks, companyOfTks, sourceTks } from "./fns/server.ts";
import { configDe, filtersDesdeQuery, normalizeState, normalizeTipo, profileOfTks, ruleOfClosing } from "./fns/policy.ts";

export * from "./client.ts";

/** JSON del server de tiquetes: `tksPlugin` + handlers + verbos + seed. */
export const tksServer: ServerPluginDef = Obj.insert(tksPlugin, {
  renombres: RENAMES_TKS,
  mcp: MCP_TKS,
  cfg: ZTksConfig,
  entities: {
    tks: {
      migraciones: MIGRACION_TKS,
      indexes: [{ columns: ["estado", "fhcre"], name: "ix_ops_tks_estado" }, { columns: ["iempresa", "estado", "fhcre"], name: "ix_ops_tks_empresa_estado" }, { columns: ["iempresa", "iusuarioAsignado"], name: "ix_ops_tks_asignado" }, { columns: ["iempresa", "tipo"], name: "ix_ops_tks_tipo" }, { columns: ["iexterno"], name: "ix_ops_tks_externo" }],
      hooks: {
        /** Alta: fecha, autor de la sesion, columna inicial tipo, prioridad y regla de cierre. */
        async prePost(this: ServerController<any>, tk: Tk, ctx: ServerCtx) {
          const cfg = configDe(this.config.plugin?.cfg);
          if (!tk.fhcre) tk.fhcre = new Date().toISOString();
          if (!tk.iusuario && ctx.session?.id) tk.iusuario = String(ctx.session.id);
          const plugin = this.config.plugin;
          // si el tiquete tiene flujo, el flujo le da el paso inicial y su SLA
          if (tk.flujo && plugin) Object.assign(tk, await completeStepOfFlujo(sourceTks(plugin), companyOfTks(ctx), tk));
          if (!tk.estado) tk.estado = normalizeState(cfg.estados?.[0] ?? "POR_HACER");
          if (!tk.tipo) tk.tipo = normalizeTipo(cfg.tipoPorDefecto ?? "GENERAL");
          if (!tk.prioridad) tk.prioridad = (cfg.prioridadPorDefecto ?? "MEDIA").toUpperCase();
          if (tk.bactivo === null || tk.bactivo === undefined) tk.bactivo = true;
          ruleOfClosing(cfg, tk);
          // el tipo manda: su catalogo dice que estados admite y que campos exige
          if (plugin) await validateAgainstType(sourceTks(plugin), cfg, companyOfTks(ctx), tk);
          return null;
        },
        /** Cambio: la regla de cierre mira el estado vigente (el de la fila si el cambio no lo trae). */
        async prePut(this: ServerController<any>, tk: Tk, ctx: ServerCtx) {
          const cfg = configDe(this.config.plugin?.cfg);
          if (!(cfg.estadosCierran ?? []).length) {
            if (!cfg.permitirFinalizadoManual) tk.bfinalizado = false;
            return null;
          }
          if (tk.estado === undefined || tk.estado === null) {
            const actual = await this.get(this.pojo(ticketKeys(this, tk)), { ...ctx, include: {} }) as Tk | null;
            if (!actual) return null;
            tk.estado = actual.estado;
          }
          ruleOfClosing(cfg, tk);
          return null;
        },
      },
      actions: {
        /** El alta es idempotente por `iexterno` (el bot puede repetirla) y deja la anotacion del alta. */
        async post(this: ServerController<any>, tk: Tk, ctx: ServerCtx, next: (arg?: Tk) => Promise<Tk>) {
          const externo = tk.iexterno;
          if (externo) {
            const previos = (await this.query({ where: { iexterno: externo }, pageSize: 1 } as never, { ...ctx, include: {} })) as unknown[];
            const previo = previos[0];
            if (previo) return previo as Tk;
          }
          const creado = await next(tk);
          const iempresa = companyOfTks(ctx);
          const iusuario = String(ctx.session?.id ?? "").trim();
          const plugin = this.config.plugin;
          if (plugin) {
            const source = sourceTks(plugin);
            await source.crearEvento({ iempresa, itk: creado.id, clase: "creado", estado: creado.estado, iusuario, texto: "Alta del tiquete", datos: { tipo: creado.tipo } });
            if (creado.iusuarioAsignado) await source.crearEvento({ iempresa, itk: creado.id, clase: "asignado", estadoAnterior: creado.estado, estado: creado.estado, iusuario, texto: "Asignado a " + creado.iusuarioAsignado, datos: { iusuarioAsignado: creado.iusuarioAsignado } });
          }
          return creado;
        },
        /** La baja es logica: el tk se archiva (`bactivo` false) y la fila se conserva. */
        async delete(this: ServerController<any>, tk: Tk, ctx: ServerCtx) {
          const keys = ticketKeys(this, tk);
          const actual = await this.get(this.pojo(keys), { ...ctx, include: {} }) as Tk | null;
          if (!actual) return null;
          return await this.put(this.pojo({ ...keys, bactivo: false }), ctx) as Tk | null;
        },
        /** Igual en el borrado en plural: se archivan, no se borran. */
        async deleteList(this: ServerController<any>, tks: Tk[], ctx: ServerCtx) {
          const out: Tk[] = [];
          for (const tk of tks) {
            const keys = ticketKeys(this, tk);
            const actual = await this.get(this.pojo(keys), { ...ctx, include: {} }) as Tk | null;
            if (!actual) continue;
            const archivado = await this.put(this.pojo({ ...keys, bactivo: false }), ctx) as Tk | null;
            if (archivado) out.push(archivado);
          }
          return out;
        },
        /** El listado del CRUD se limita a la empresa de la sesion (si la hay). */
        async query(this: ServerController<any>, spec: QuerySpec<Tk>, ctx: ServerCtx, next: (arg?: QuerySpec<Tk>) => Promise<Tk[]>) {
          const claims = (ctx.session?.claims ?? {}) as { iempresa?: unknown };
          const iempresa = String(claims.iempresa ?? "").trim();
          const where = { ...((spec?.where ?? {}) as Record<string, unknown>) };
          if (iempresa && where["iempresa"] === undefined) where["iempresa"] = iempresa;
          return await next({ ...spec, where });
        },
      },
    },
    tipos: { migraciones: MIGRACION_TIPOS },
    eventos: { indexes: [{ columns: ["itk", "id"], name: "ix_ops_tks_eventos_tk" }], migraciones: MIGRACION_EVENTS },
  },
  irregularPaths: {
    mis: {
      /** `GET tks/s/mis`: los tks que la sesion puede ver (creador, asignados por usuario, rol o grupo). */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PageTks> {
        const c = await contextTks(this, i, ctx);
        return ticketsVisible(sourceTks(this), c.iempresa, profileOfTks(ctx.session), filtersDesdeQuery(i.query));
      },
    },
    catalogo: {
      /** `GET tks/s/catalogo`: los tipos de la empresa con sus estados y sus campos. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<TipoTkRow[]> {
        const c = await contextTks(this, i, ctx);
        return catalogOfTipos(sourceTks(this), c.iempresa);
      },
    },
    tipo: {
      /** `PUT tks/s/catalogo/{tipo}`: define o cambia un tipo de la empresa sin tocar codigo. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<TipoTkRow> {
        const c = await contextTks(this, i, ctx);
        return defineTipo(sourceTks(this), configDe(this.cfg), c.iempresa, i.params["tipo"] ?? "", validado<TipoTkInput>(ZTipoCatalogTk, i.body));
      },
    },
    flujos: {
      /** `GET tks/s/flujos`: los flujos de la empresa con sus pasos (la maquina de estados que declaro la app). */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<FlujoRow[]> {
        const c = await contextTks(this, i, ctx);
        return flujosOf(sourceTks(this), c.iempresa);
      },
    },
    flujo: {
      /** `PUT tks/s/flujos/{flujo}`: define o cambia un flujo (los pasos, en orden) sin tocar codigo. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<FlujoRow> {
        const c = await contextTks(this, i, ctx);
        return defineFlujo(sourceTks(this), c.iempresa, i.params["flujo"] ?? "", validado<FlujoInput>(ZFlujoCatalogTk, i.body));
      },
    },
    transicion: {
      /** `POST tks/{id}/transicion`: avanza el tiquete al paso que el flujo permite (y renueva su SLA). */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextTks(this, i, ctx);
        return applyStep(sourceTks(this), c.iempresa, c.iusuario, i.params["id"] ?? "", validado<TransitionInput>(ZTransition, i.body));
      },
    },
    vencidos: {
      /** `GET tks/s/vencidos`: los tiquetes que han pasado el SLA de su paso. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ExpiredTk[]> {
        const c = await contextTks(this, i, ctx);
        return tksExpired(sourceTks(this), c.iempresa);
      },
    },
    historial: {
      /** `GET tks/{id}/historial`: los eventos del tk, en orden de llegada. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetailTk> {
        const c = await contextTks(this, i, ctx);
        return ticketDetail(sourceTks(this), c.iempresa, i.params["id"] ?? "");
      },
    },
    asignacion: {
      /** `POST tks/{id}/asignacion`: le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextTks(this, i, ctx);
        return assignTicket(sourceTks(this), configDe(this.cfg), c.iempresa, c.iusuario, i.params["id"] ?? "", validado<AssignInput>(ZAssign, i.body));
      },
    },
    adopcion: {
      /** `POST tks/{id}/adopcion`: el usuario de la sesion toma el tk. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextTks(this, i, ctx);
        return adoptTicket(sourceTks(this), configDe(this.cfg), c.iempresa, c.iusuario, i.params["id"] ?? "");
      },
    },
    estado: {
      /** `POST tks/{id}/estado`: mueve el tk por la maquina de estados y deja el comentario en el historial. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Tk> {
        const c = await contextTks(this, i, ctx);
        const chat = (i.body as { ichat?: string | null } | null)?.ichat ?? null;
        return changeStateTicket(sourceTks(this), configDe(this.cfg), c.iempresa, c.iusuario, i.params["id"] ?? "", validado<StateInput>(ZState, i.body), chat);
      },
    },
    comentario: {
      /** `POST tks/{id}/comentario`: agrega un comentario al historial. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ evento: EventTk }> {
        const c = await contextTks(this, i, ctx);
        const event = await commentTicket(sourceTks(this), c.iempresa, c.iusuario, i.params["id"] ?? "", validado<CommentInput>(ZComment, i.body));
        return { evento: event };
      },
    },
    chat: {
      /** `GET tks/s/chat?ichat=`: los tks de esa conversacion, el mas reciente primero. */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ ichat: string; tks: Tk[] }> {
        const c = await contextTks(this, i, ctx);
        const ichat = i.query.get("ichat") ?? "";
        if (!ichat) throw new ValidationError("Falta ichat");
        const tks = await ticketsOfChat(sourceTks(this), c.iempresa, ichat);
        return { ichat, tks };
      },
    },
    clasificar: {
      /** `POST tks/s/clasificar`: decide TIQUETE vs ERROR del sistema y crea lo que corresponda (el bot la llama). */
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<import("./schemas.ts").Classification> {
        const c = await contextTks(this, i, ctx);
        return classifyTicket(sourceTks(this), configDe(this.cfg), c.iempresa, c.iusuario, validado<ClassifyInput>(ZClassify, i.body));
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const v: VerbsTks = {
      crearTk: (iempresa, iusuario, input) => createTicket(sourceTks(this), configDe(this.cfg), iempresa, iusuario, validado<TkInput>(ZTkInput, input)),
      listarTks: (iempresa, filters) => listTickets(sourceTks(this), iempresa, "", filters),
      detalleTk: (iempresa, id) => ticketDetail(sourceTks(this), iempresa, id),
      cambiarTk: (iempresa, id, change) => changeTicket(sourceTks(this), configDe(this.cfg), iempresa, "", id, validado<TkChange>(ZTkChange, change)),
      archivarTk: (iempresa, id) => archiveTicket(sourceTks(this), iempresa, "", id),
      asignarTk: (iempresa, id, input) => assignTicket(sourceTks(this), configDe(this.cfg), iempresa, "", id, validado<AssignInput>(ZAssign, input)),
      adoptarTk: (iempresa, iusuario, id) => adoptTicket(sourceTks(this), configDe(this.cfg), iempresa, iusuario, id),
      cambiarEstadoTk: (iempresa, iusuario, id, input) => changeStateTicket(sourceTks(this), configDe(this.cfg), iempresa, iusuario, id, validado<StateInput>(ZState, input)),
      comentarTk: (iempresa, iusuario, id, input) => commentTicket(sourceTks(this), iempresa, iusuario, id, validado<CommentInput>(ZComment, input)),
      catalogoTk: (iempresa) => catalogOfTipos(sourceTks(this), iempresa),
      flujosTk: (iempresa) => flujosOf(sourceTks(this), iempresa),
      definirFlujoTk: (iempresa, flujo, input) => defineFlujo(sourceTks(this), iempresa, flujo, validado<FlujoInput>(ZFlujoCatalogTk, input)),
      transicionarTk: (iempresa, iusuario, id, input) => applyStep(sourceTks(this), iempresa, iusuario, id, validado<TransitionInput>(ZTransition, input)),
      vencidosTk: (iempresa) => tksExpired(sourceTks(this), iempresa),
      definirTipoTk: (iempresa, tipo, input) => defineTipo(sourceTks(this), configDe(this.cfg), iempresa, tipo, validado<TipoTkInput>(ZTipoCatalogTk, input)),
      tksDeChat: (iempresa, ichat) => ticketsOfChat(sourceTks(this), iempresa, ichat),
      stateFromChat: (iempresa, iusuario, input) => stateFromChat(sourceTks(this), configDe(this.cfg), iempresa, iusuario, validado<StateChatInput>(ZStateChat, input)),
      clasificarTk: (iempresa, iusuario, input) => classifyTicket(sourceTks(this), configDe(this.cfg), iempresa, iusuario, validado<ClassifyInput>(ZClassify, input)),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas) y siembra los tipos declarados en cfg.tipos. */
  async seed(this: ServerPlugin) {
    const ct = this.controllers["tks"]!;
    const computed: Record<string, ComputedSql> = { ...(ct.config.computed ?? {}) };
    const messages = findController("mensajes");
    if (messages && messages.db === ct.db) computed["qtotalmensajes"] = (h: ComputedHelpers) => ticketMessages(h, messages.table);
    const ratings = findController("calificaciones");
    if (ratings && ratings.db === ct.db) computed["qcalificacion"] = (h: ComputedHelpers) => ticketRating(h, ratings.table);
    ct.config.computed = computed;
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
    for (const t of configDe(this.cfg).tipos ?? []) {
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const input = { nombre: t.nombre, ...(t.descripcion === undefined ? {} : { descripcion: t.descripcion }), ...(t.estados === undefined ? {} : { estados: t.estados }), ...(t.cierran === undefined ? {} : { cierran: t.cierran }), ...(t.campos === undefined ? {} : { campos: t.campos }), ...(t.bactivo === undefined ? {} : { bactivo: t.bactivo }) };
      await defineTipo(sourceTks(this), configDe(this.cfg), t.iempresa, t.tipo, input);
    }
    for (const f of configDe(this.cfg).flujos ?? []) {
      // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
      const input = { nombre: f.nombre, ...(f.descripcion === undefined ? {} : { descripcion: f.descripcion }), pasos: f.pasos, ...(f.bactivo === undefined ? {} : { bactivo: f.bactivo }) };
      await defineFlujo(sourceTks(this), f.iempresa, f.flujo, input);
    }
    // los reportes del plugin eliminado (si los hay) son tiquetes: se copian y su tabla vieja se borra
    await migraReportsATks(this);
  },
}) as ServerPluginDef;
