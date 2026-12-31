/**
 * Plugin de pagos (server): los intentos de pago de una app (transferencia, tarjeta y efectivo) y su historial.
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un pago de otra app es 404 (nunca se distingue).
 * - Cada cambio de estado deja su evento en el historial y avisa al consumidor (`alCambiarEstado`).
 * - Los PROVEEDORES (simulado, wompi, stripe, mercadopago y manual) son adaptadores: el server los arma con la
 *   configuración y la lógica llama al que toca.
 *
 * Aquí NO hay lógica: la lógica vive en `fns/` (las reglas del pago, las operaciones sobre las tablas, los adaptadores y la fábrica);
 * este fichero CABLEA (los handlers de las rutas, el MCP, los verbos y la semilla).
 *
 * ```ts
 * const pagos = createServer(pagosServer, { db, cfg: { proveedores: { wompi: { llave: "env:WOMPI_LLAVE" } } } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { pagosPlugin } from "./client.ts";
import { appDe, filtrosDe } from "./fns/reglas.ts";
import { comprobante, consultaIntento, crearIntento, historial, historialIntento, intentoPorRef, listarPagos, moverEstado, simular, subirComprobante, verificarPago, webhookPago } from "./fns/operaciones.ts";
import { contextoDe, contextoPagos, requestPara } from "./fns/servidor.ts";
import { appDePeticion, cifraLasLlaves, guardarReparto, motivoDeBorrado, resumenDe, soloLaApp, validaLaCuenta, validaElReparto, validaElValor } from "./fns/pasarelas.ts";
import { RENOMBRES_PAGOS } from "./schemas.ts";
import { ACCION_ADMINISTRAR_PASARELAS, ACCION_VER_PASARELAS, MCP_PAGOS, ZComprobanteInput, ZEntradaReparto, ZPagosConfig, ZSimularInput, ZVerificarInput } from "./schemas.ts";
import type { ComprobanteInput, ComprobantePago, DetalleIntento, EntradaReparto, EventoVista, FilaPasarela, IntentoInput, IntentoPago, PaginaPagos, RepartoGuardado, ResumenPagos, RespuestaWebhook, SimularInput, VerificarInput, VerbosPagos } from "./schemas.ts";

export * from "./client.ts";
export { crearPagos } from "./fns/fabrica.ts";

/** JSON del server de pagos: `pagosPlugin` + handlers + MCP + verbos + seed. */
export const pagosServer: ServerPluginDef = Obj.insert(pagosPlugin, {
  renombres: RENOMBRES_PAGOS,
  acciones: [
    { clave: "pagos.ver", grupo: "pagos", descripcion: "Ver los pagos" },
    { clave: "pagos.verificar", grupo: "pagos", descripcion: "Verificar un pago" },
    { clave: ACCION_VER_PASARELAS, grupo: "pagos", descripcion: "Ver las pasarelas de cobro, su reparto y sus valores de fabrica" },
    { clave: ACCION_ADMINISTRAR_PASARELAS, grupo: "pagos", descripcion: "Administrar las pasarelas de cobro, su reparto y sus valores de fabrica" },
  ],
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): el pago por su token y su historial. */
  mcp: MCP_PAGOS,
  cfg: ZPagosConfig,
  entities: {
    intentos: { indexes: [{ columns: ["iapp", "estado", "fhcre"], name: "ix_pag_estado" }, { columns: ["iapp", "fhcre"], name: "ix_pag_app" }, { columns: ["itiquete"], name: "ix_pag_tiquete" }] },
    eventos: { indexes: [{ columns: ["ipago", "id"], name: "ix_pag_eventos_pago" }] },
    pasarelas: {
      hidden: ["llaves"],
      indexes: [{ columns: ["iapp", "metodo"], name: "ix_pag_pasarelas_metodo" }],
      hooks: {
        /** Alta: la app (de la cabecera o de la sesion), la fecha y las llaves CIFRADAS (de las que solo sale la mascara). */
        async prePost(this: ServerController<any>, p: Record<string, unknown>, ctx: ServerCtx) {
          const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
          if (!iapp) return "Falta la app: envia la cabecera x-app";
          p["iapp"] = iapp;
          if (!p["fhcre"]) p["fhcre"] = new Date().toISOString();
          if (p["bactiva"] === undefined || p["bactiva"] === null) p["bactiva"] = true;
          return await cifraLasLlaves(contextoDe(this.config.plugin as ServerPlugin), p);
        },
        /** Cambio: si traen llaves, se cifran otra vez (y sale su mascara nueva). */
        async prePut(this: ServerController<any>, p: Record<string, unknown>) {
          return await cifraLasLlaves(contextoDe(this.config.plugin as ServerPlugin), p);
        },
      },
      actions: {
        /** El listado: solo las pasarelas de la app de la peticion. */
        async list(this: ServerController<any>, _arg: undefined, ctx: ServerCtx, next: (arg?: unknown) => Promise<unknown[]>) {
          const filas = await next();
          return soloLaApp(filas as { iapp?: string | null }[], ctx);
        },
        /** La consulta: solo las pasarelas de la app de la peticion. */
        async query(this: ServerController<any>, _arg: unknown, ctx: ServerCtx, next: (arg?: unknown) => Promise<unknown[]>) {
          const filas = await next();
          return soloLaApp(filas as { iapp?: string | null }[], ctx);
        },
        /** Una pasarela de otra app no existe (404). */
        async get(this: ServerController<any>, arg: Record<string, unknown>, ctx: ServerCtx, next: (arg?: Record<string, unknown>) => Promise<unknown>) {
          const fila = (await next(arg)) as { iapp?: string | null } | null;
          const app = appDePeticion(ctx);
          if (fila && app && fila.iapp !== app) return null;
          return fila;
        },
        /** La baja: el efectivo es de fabrica y una pasarela con enlaces vivos o con repartos activos no se borra. */
        async delete(this: ServerController<any>, p: Record<string, unknown>, ctx: ServerCtx, next: (arg?: Record<string, unknown>) => Promise<unknown>) {
          const plugin = this.config.plugin;
          if (!plugin) return await next(p);
          const ctxPagos = contextoDe(plugin);
          const fila = await ctxPagos.pasarelas.get({ ipasarela: String(p["ipasarela"] ?? "") });
          if (!fila) return await next(p);
          const pasarela = fila as unknown as FilaPasarela;
          const app = appDePeticion(ctx);
          if (app && pasarela.iapp !== app) throw new HttpError(404, "Esa pasarela no existe");
          const motivo = await motivoDeBorrado(ctxPagos, pasarela.iapp, pasarela);
          if (motivo) throw new HttpError(409, motivo);
          return await next(p);
        },
      },
    },
    cuentas: {
      indexes: [{ columns: ["ipasarela"], name: "ix_pag_cuentas_pasarela" }],
      actions: {
        /** El listado: solo las cuentas de la app de la peticion. */
        async list(this: ServerController<any>, _arg: undefined, ctx: ServerCtx, next: (arg?: unknown) => Promise<unknown[]>) {
          const filas = await next();
          return soloLaApp(filas as { iapp?: string | null }[], ctx);
        },
        /** La consulta: solo las cuentas de la app de la peticion. */
        async query(this: ServerController<any>, _arg: unknown, ctx: ServerCtx, next: (arg?: unknown) => Promise<unknown[]>) {
          const filas = await next();
          return soloLaApp(filas as { iapp?: string | null }[], ctx);
        },
      },
      hooks: {
        /** Alta: el metodo sale de la pasarela y hace falta cuenta o llave Bre-B. */
        async prePost(this: ServerController<any>, p: Record<string, unknown>, _ctx: ServerCtx) {
          return await validaLaCuenta(contextoDe(this.config.plugin as ServerPlugin), p);
        },
        /** Cambio: los mismos requisitos del alta. */
        async prePut(this: ServerController<any>, p: Record<string, unknown>, _ctx: ServerCtx) {
          return await validaLaCuenta(contextoDe(this.config.plugin as ServerPlugin), p);
        },
      },
    },
    repartos: {
      indexes: [{ columns: ["iapp", "iempresa"], name: "ix_pag_repartos_empresa" }, { columns: ["iempresa", "ipasarela"], name: "ix_pag_repartos_unico", unique }],
      actions: {
        /** El listado: solo los repartos de la app de la peticion. */
        async list(this: ServerController<any>, _arg: undefined, ctx: ServerCtx, next: (arg?: unknown) => Promise<unknown[]>) {
          const filas = await next();
          return soloLaApp(filas as { iapp?: string | null }[], ctx);
        },
        /** La consulta: solo los repartos de la app de la peticion. */
        async query(this: ServerController<any>, _arg: unknown, ctx: ServerCtx, next: (arg?: unknown) => Promise<unknown[]>) {
          const filas = await next();
          return soloLaApp(filas as { iapp?: string | null }[], ctx);
        },
      },
      hooks: {
        /** Alta: el metodo y la app salen de la pasarela del reparto. */
        async prePost(this: ServerController<any>, p: Record<string, unknown>, _ctx: ServerCtx) {
          return await validaElReparto(contextoDe(this.config.plugin as ServerPlugin), p);
        },
        /** Cambio: los mismos requisitos del alta. */
        async prePut(this: ServerController<any>, p: Record<string, unknown>, _ctx: ServerCtx) {
          return await validaElReparto(contextoDe(this.config.plugin as ServerPlugin), p);
        },
      },
    },
    valores: {
      indexes: [{ columns: ["proveedor"], name: "ix_pag_valores_proveedor", unique }],
      hooks: {
        /** Alta: la fecha del valor de fabrica la pone el servidor. */
        prePost(_this: ServerController<any>, p: Record<string, unknown>, _ctx: ServerCtx) {
          return validaElValor(p);
        },
        /** Cambio: la fecha se actualiza. */
        prePut(_this: ServerController<any>, p: Record<string, unknown>, _ctx: ServerCtx) {
          return validaElValor(p);
        },
      },
    },
  },
  irregularPaths: {
    guardarReparto: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<RepartoGuardado> {
        const d = validado<EntradaReparto>(ZEntradaReparto, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await guardarReparto(this["contexto"], iapp, d);
      },
    },
    resumen: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResumenPagos> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await resumenDe(this["contexto"], iapp, i.query.get("iempresa"), i.query.get("desde"), i.query.get("hasta"));
      },
    },
    crearIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await crearIntento(this["contexto"], iapp, i.body as IntentoInput);
      },
    },
    consultaIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleIntento> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await consultaIntento(this["contexto"], i.params["referencia"] ?? "", iapp);
      },
    },
    historialIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<EventoVista[]> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        const eventos = await historialIntento(this["contexto"], i.params["referencia"] ?? "", iapp);
        return eventos.map((e) => ({ id: e.id, clase: e.clase, estadoAnterior: e.estadoAnterior, estado: e.estado, fhcre: e.fhcre }));
      },
    },
    comprobanteIntento: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ComprobantePago> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await comprobante(this["contexto"], i.params["referencia"] ?? "", iapp);
      },
    },
    subirComprobante: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<ComprobanteInput>(ZComprobanteInput, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await subirComprobante(this["contexto"], d.referencia, d.comprobante, iapp);
      },
    },
    verificarPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<VerificarInput>(ZVerificarInput, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        const intento = await intentoPorRef(this["contexto"], d.ipago ?? null, d.referencia ?? null);
        if (!intento) throw new NotFoundError("Ese pago no existe");
        return await verificarPago(this["contexto"], intento.ipago, d.estado, d.nota ?? null, iapp);
      },
    },
    webhookPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<RespuestaWebhook> {
        return await webhookPago(this["contexto"], (i.params["proveedor"] ?? "").trim().toLowerCase(), requestPara(i));
      },
    },
    listarPagos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaPagos> {
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await listarPagos(this["contexto"], iapp, filtrosDe(i.query));
      },
    },
    simularPago: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IntentoPago> {
        const d = validado<SimularInput>(ZSimularInput, i.body);
        const iapp = appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
        return await simular(this["contexto"], i.params["ipago"] ?? "", d.resultado, iapp);
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const ctx = contextoPagos(this);
    /** El contexto del plugin (las tablas, la configuración, los adaptadores y el aviso). */
    this["contexto"] = ctx;
    const v: VerbosPagos = {
      crearIntento: (iapp, input) => crearIntento(ctx, iapp, input),
      consultaIntento: (referencia) => consultaIntento(ctx, referencia, null),
      subirComprobante: (referencia, comprobante, iapp) => subirComprobante(ctx, referencia, comprobante, iapp ?? null),
      verificarPago: (ipago, estado, nota, iapp) => verificarPago(ctx, ipago, estado, nota ?? null, iapp ?? null),
      listarPagos: (iapp, filtros) => listarPagos(ctx, iapp, filtros),
      webhookPago: (proveedor, request) => webhookPago(ctx, proveedor, request),
      simular: (ipago, resultado, iapp) => simular(ctx, ipago, resultado, iapp ?? null),
      historial: (ipago) => historial(ctx, ipago),
      historialIntento: (referencia) => historialIntento(ctx, referencia, null),
      moverEstado: (ipago, nuevo, clase, datos) => moverEstado(ctx, ipago, nuevo, clase ?? "estado", datos),
      comprobante: (referencia) => comprobante(ctx, referencia, null),
      guardarReparto: (iapp, entrada) => guardarReparto(ctx, iapp, entrada),
      resumen: (iapp, iempresa, desde, hasta) => resumenDe(ctx, iapp, iempresa ?? null, desde ?? null, hasta ?? null),
    };
    Object.assign(this, v);
  },
  /**
   * Crea sus tablas y les SUME las columnas nuevas (idem): `medio_pago`, `txn_id`, `fh_pago`, `motivo` y
   * `numero_comprobante` se agregan solas la primera vez que corre el seed (no se borra ni se cambia nada viejo).
   */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;
