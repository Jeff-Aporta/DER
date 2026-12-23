/**
 * Plugin de carrito (server): los carritos de venta de una app (aislados por `iapp`), con sus lineas, sus totales y su
 * estado (`abierto` → `confirmado` → `cobrado`).
 *
 * - El AISLAMIENTO: todo se filtra por `iapp`; un carrito de otra app es 404 (nunca se distingue).
 * - Los TOTALES los calcula el server (el precio por la cantidad, menos el descuento de la promocion).
 * - El CATALOGO lo consulta el plugin a traves del consumidor (los servicios `producto`, `busqueda` y `promociones`).
 * - Cada cambio avisa en vivo por el WebSocket de DER y se lo pasa al consumidor (`alCambio`).
 *
 * Aqui NO hay logica: la logica vive en `fns/` (las reglas, las operaciones sobre las tablas, el puente con el server y la
 * fabrica); este fichero CABLEA (los handlers de las rutas, los verbos, el MCP y la semilla).
 *
 * ```ts
 * const carritos = createServer(carritosServer, { db, cfg: { moneda: "COP" }, services: { producto, busqueda, promociones, sala } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { carritosPlugin } from "./client.ts";
import { actorDe, appDe, contextoCarrito, filtrosDe } from "./fns/contexto.ts";
import { agregarLinea, buscarProductos, cobrarCarrito, confirmarCarrito, consultaCarrito, listarCarritos, modificarLinea, quitarLinea } from "./fns/logica.ts";
import { ACCIONES_CARRITO, MCP_CARRITO } from "./schemas.ts";
import type { AgregarLinea, Carrito, DetalleCarrito, FiltrosProductos, ModificarLinea, ProductoCarrito, QuitarLinea, TransicionCarrito, VerbosCarrito } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de carrito: `carritosPlugin` + handlers + verbos + MCP + seed. */
export const carritosServer: ServerPluginDef = Obj.insert(carritosPlugin, {
  acciones: ACCIONES_CARRITO,
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): el carrito, sus lineas y el cobro. */
  mcp: MCP_CARRITO,
  entities: {
    carritos: { indexes: [{ columns: ["iapp", "ichat"], name: "ix_car_carritos_chat" }, { columns: ["iapp", "icliente"], name: "ix_car_carritos_cliente" }, { columns: ["iapp", "estado"], name: "ix_car_carritos_estado" }] },
    lineas: { indexes: [{ columns: ["icarrito"], name: "ix_car_lineas_carrito" }, { columns: ["iproducto"], name: "ix_car_lineas_producto" }] },
  },
  irregularPaths: {
    consultaCarrito: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleCarrito> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const detalle = await consultaCarrito(contextoCarrito(this), iapp, filtrosDe(i));
        if (!detalle) throw new NotFoundError("Ese carrito no existe");
        return detalle;
      },
    },
    listarCarritos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Carrito[]> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await listarCarritos(contextoCarrito(this), iapp, filtrosDe(i));
      },
    },
    agregarLinea: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleCarrito> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await agregarLinea(contextoCarrito(this), iapp, i.body as AgregarLinea, actorDe(ctx));
      },
    },
    modificarLinea: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleCarrito> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await modificarLinea(contextoCarrito(this), iapp, i.body as ModificarLinea);
      },
    },
    quitarLinea: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DetalleCarrito> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await quitarLinea(contextoCarrito(this), iapp, i.body as QuitarLinea);
      },
    },
    confirmarCarrito: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Carrito> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const cuerpo = i.body as TransicionCarrito;
        const actor = actorDe(ctx);
        return await confirmarCarrito(contextoCarrito(this), iapp, actor ? { ...cuerpo, iusuario: actor } : cuerpo);
      },
    },
    cobrarCarrito: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Carrito> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const cuerpo = i.body as TransicionCarrito;
        const actor = actorDe(ctx);
        return await cobrarCarrito(contextoCarrito(this), iapp, actor ? { ...cuerpo, iusuario: actor } : cuerpo);
      },
    },
    buscarProductos: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ProductoCarrito[]> {
        const iapp = appDe(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const limite = Number(i.query.get("limite") ?? 50) || 50;
        const filtros: FiltrosProductos = { limite };
        const q = i.query.get("q");
        if (q) filtros.q = q;
        return await buscarProductos(contextoCarrito(this), iapp, filtros);
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const ctx = contextoCarrito(this);
    /** El contexto del plugin (las dos tablas, la configuracion y los servicios del consumidor). */
    this["contexto"] = ctx;
    const v: VerbosCarrito = {
      consultaCarrito: (iapp, filtros) => consultaCarrito(ctx, iapp, filtros),
      listarCarritos: (iapp, filtros, limite) => listarCarritos(ctx, iapp, filtros, limite),
      agregarLinea: (iapp, input, iusuario) => agregarLinea(ctx, iapp, input, iusuario),
      modificarLinea: (iapp, input) => modificarLinea(ctx, iapp, input),
      quitarLinea: (iapp, input) => quitarLinea(ctx, iapp, input),
      confirmarCarrito: (iapp, input) => confirmarCarrito(ctx, iapp, input),
      cobrarCarrito: (iapp, input) => cobrarCarrito(ctx, iapp, input),
      buscarProductos: (iapp, filtros) => buscarProductos(ctx, iapp, filtros),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas) en cualquier motor. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;
