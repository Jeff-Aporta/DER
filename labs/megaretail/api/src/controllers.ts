/**
 * Controllers de servidor del dominio: SQL sólo en `computed` (columna virtual `critico`); los flujos de negocio y los
 * reportes se cuelgan como handlers de los `paths` declarados en el dominio (`this` = el controller).
 */
import type { Database, ExtraRouteInput, ServerCtx } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { CategoryEntity, ClientEntity, DetailVentaEntity, InventarioSedeEntity, MovimientoInventarioEntity, ProductoEntity, ProductoProviderEntity, ProviderEntity, SedeEntity, VendedorEntity, VentaEntity } from "./domain/index.ts";
import type { Controllers, ProductoProvider } from "./schemas.ts";
import { ajustarPrecios, revokeVenta, comprar, cleanProducts, registerVenta, transferir } from "./flows.ts";
import { alertsStock, clientsFieles, cuboSales, rankingVendedores } from "./reports.ts";

/** Arma los once controllers sobre la base dada; los handlers de los paths reciben el mapa completo por clausura. */
export function buildControllers(db: Database): Controllers {
  const c = {} as Controllers;
  c.sedes = new ServerController(SedeEntity, { db, exposeDoc: true });
  c.proveedores = new ServerController(ProviderEntity, { db, exposeDoc: true });
  c.categorias = new ServerController(CategoryEntity, { db, exposeDoc: true });
  c.productos = new ServerController(ProductoEntity, {
    db, exposeDoc: true,
    paths: {
      ajustePrecios: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => ajustarPrecios(c, input.body, ctx) },
      limpieza: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => cleanProducts(c, input.body, ctx) },
    },
  });
  c.productosProveedores = new ServerController(ProductoProviderEntity, {
    db, exposeDoc: true,
    actions: {
      /** Al cambiar `costo_compra` se conserva el costo anterior: así "subió su costo" es un hecho consultable. */
      async put(pp: ProductoProvider, ctx, next) {
        if (pp.costo_compra == null) return next(pp);
        const actual = await c.productosProveedores.get(pp.pkOnly(), { ...ctx, include: {} });
        if (actual && actual.costo_compra != null && actual.costo_compra !== pp.costo_compra) pp.costo_anterior = actual.costo_compra;
        return next(pp);
      },
    },
  });
  c.inventarios = new ServerController(InventarioSedeEntity, {
    db, exposeDoc: true,
    computed: { critico: "{stock_actual} < {stock_minimo}" },
    paths: {
      compra: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => comprar(c, input.body, ctx) },
      transferencia: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => transferir(c, input.body, ctx) },
      alertas: { handler: (_input: ExtraRouteInput, ctx: ServerCtx) => alertsStock(c, ctx) },
    },
  });
  c.vendedores = new ServerController(VendedorEntity, {
    db, exposeDoc: true,
    paths: {
      ranking: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => rankingVendedores(c, input.query, ctx) },
    },
  });
  c.clientes = new ServerController(ClientEntity, {
    db, exposeDoc: true,
    paths: {
      fieles: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => clientsFieles(c, input.query, ctx) },
    },
  });
  c.ventas = new ServerController(VentaEntity, {
    db, exposeDoc: true,
    defaultOrder: "-fecha_venta",
    paths: {
      registrar: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => registerVenta(c, input.body, ctx) },
      anular: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => revokeVenta(c, Number(input.pks?.[0]), input.body, ctx) },
      cubo: { handler: (input: ExtraRouteInput, ctx: ServerCtx) => cuboSales(c, input.query, ctx) },
    },
  });
  c.detalles = new ServerController(DetailVentaEntity, { db, exposeDoc: true });
  c.movimientos = new ServerController(MovimientoInventarioEntity, { db, exposeDoc: true, defaultOrder: "-fecha" });
  return c;
}
