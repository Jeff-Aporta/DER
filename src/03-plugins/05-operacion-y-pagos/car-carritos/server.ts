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
 * const carritos = createServer(cartServer, { db, cfg: { moneda: "COP" }, services: { producto, busqueda, promociones, sala } });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { cartPlugin } from "./client.ts";
import { actorOf, appOf, cartContext, filtersOf } from "./fns/contexto.ts";
import { addLine, chargeCart, confirmCart, getCart, listCarts, removeLine, searchProducts, updateLine } from "./fns/logica.ts";
import { CART_ACTIONS, MCP_CART } from "./schemas.ts";
import type { AddLineInput, Cart, CartDetail, CartTransitionInput, CartVerbs, CatalogProduct, ProductFilters, RemoveLineInput, UpdateLineInput } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de carrito: `cartPlugin` + handlers + verbos + MCP + seed. */
export const cartServer: ServerPluginDef = Obj.insert(cartPlugin, {
  acciones: CART_ACTIONS,
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): el carrito, sus lineas y el cobro. */
  mcp: MCP_CART,
  entities: {
    carritos: { indexes: [{ columns: ["iapp", "ichat"], name: "ix_car_carritos_chat" }, { columns: ["iapp", "icliente"], name: "ix_car_carritos_cliente" }, { columns: ["iapp", "estado"], name: "ix_car_carritos_estado" }] },
    lineas: { indexes: [{ columns: ["icarrito"], name: "ix_car_lineas_carrito" }, { columns: ["iproducto"], name: "ix_car_lineas_producto" }] },
  },
  irregularPaths: {
    getCart: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CartDetail> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const detail = await getCart(cartContext(this), iapp, filtersOf(i));
        if (!detail) throw new NotFoundError("Ese carrito no existe");
        return detail;
      },
    },
    listCarts: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Cart[]> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await listCarts(cartContext(this), iapp, filtersOf(i));
      },
    },
    addLine: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CartDetail> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await addLine(cartContext(this), iapp, i.body as AddLineInput, actorOf(ctx));
      },
    },
    updateLine: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CartDetail> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await updateLine(cartContext(this), iapp, i.body as UpdateLineInput);
      },
    },
    removeLine: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CartDetail> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        return await removeLine(cartContext(this), iapp, i.body as RemoveLineInput);
      },
    },
    confirmCart: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Cart> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const body = i.body as CartTransitionInput;
        const actor = actorOf(ctx);
        return await confirmCart(cartContext(this), iapp, actor ? { ...body, iusuario: actor } : body);
      },
    },
    chargeCart: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Cart> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const body = i.body as CartTransitionInput;
        const actor = actorOf(ctx);
        return await chargeCart(cartContext(this), iapp, actor ? { ...body, iusuario: actor } : body);
      },
    },
    searchProducts: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CatalogProduct[]> {
        const iapp = appOf(i, ctx);
        if (!iapp) throw new ValidationError("Falta la app: envia la cabecera x-app");
        const limit = Number(i.query.get("limite") ?? 50) || 50;
        const filters: ProductFilters = { limite: limit };
        const q = i.query.get("q");
        if (q) filters.q = q;
        return await searchProducts(cartContext(this), iapp, filters);
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const ctx = cartContext(this);
    /** El contexto del plugin (las dos tablas, la configuracion y los servicios del consumidor). */
    this["contexto"] = ctx;
    const v: CartVerbs = {
      getCart: (iapp, filters) => getCart(ctx, iapp, filters),
      listCarts: (iapp, filters, limit) => listCarts(ctx, iapp, filters, limit),
      addLine: (iapp, input, iusuario) => addLine(ctx, iapp, input, iusuario),
      updateLine: (iapp, input) => updateLine(ctx, iapp, input),
      removeLine: (iapp, input) => removeLine(ctx, iapp, input),
      confirmCart: (iapp, input) => confirmCart(ctx, iapp, input),
      chargeCart: (iapp, input) => chargeCart(ctx, iapp, input),
      searchProducts: (iapp, filters) => searchProducts(ctx, iapp, filters),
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
