/** `preConfirm`: regla general que corre en TODAS las acciones (antes del pre* específico). */
import { assertEquals, assertRejects } from "@std/assert";
import type { ConfirmInput } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ServerController, ValidationError } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { Producto } from "@Jeff-Aporta/DER/labs/examples/domain.ts";
import { CategoryEntity, ProductoEntity } from "@Jeff-Aporta/DER/labs/examples/domain.ts";
import { CFG_TABLE } from "@Jeff-Aporta/DER/labs/examples/backend.ts";

Deno.test("preConfirm: corre en todas las acciones con su entrada tipada, antes del pre* específico", async () => {
  const db = sqliteDatabase(":memory:", { cfg: CFG_TABLE });
  const vistos: string[] = [];
  const order: string[] = [];
  new ServerController(CategoryEntity, { db, table: "categorias" });
  const products = new ServerController(ProductoEntity, {
    db,
    table: "productos",
    hooks: {
      preConfirm(input: ConfirmInput<Producto>, ctx) {
        vistos.push(input.action === "endpoint" ? `endpoint:${input.name}` : input.action);
        order.push("confirm");
        if (ctx.state["bloqueado"]) return "Servicio en mantenimiento";
        // estrechamiento por `action`: arg es exactamente el tipo de esa acción
        if (input.action === "post" && input.arg.nombre === "prohibido") return "Nombre prohibido";
        if (input.action === "putCfg" && "secreto" in input.cambios) return "No se puede tocar 'secreto'";
        if (input.action === "query" && (input.arg.pageSize ?? 0) > 100) return "Máximo 100 por página";
        return null;
      },
      prePost() { order.push("prePost"); },
    },
    endpoints: { ajustarStock: { handler: (p: Producto) => p }, importar: { handler: (l: Producto[]) => l } },
  });
  await db.seed();
  try {
    const p = await products.post({ nombre: "A", precio: 1 });
    assertEquals(order, ["confirm", "prePost"]);
    await products.get(p);
    await products.put({ iproducto: p.iproducto, precio: 2 });
    await products.list();
    await products.query({});
    await products.postList([{ nombre: "B", precio: 1 }]);
    await products.putList([{ iproducto: p.iproducto, precio: 3 }]);
    await products.call("ajustarStock", { iproducto: p.iproducto });
    await products.call("importar", []);
    await products.getCfg();
    await products.putCfg({ stockMinimo: 3 });
    await products.deleteList([{ iproducto: p.iproducto }]);
    assertEquals(vistos, [
      "post", "get", "put", "list", "query", "postList", "putList",
      "endpoint:ajustarStock", "endpoint:importar", "getCfg", "putCfg", "deleteList",
    ]);

    await assertRejects(() => products.post({ nombre: "prohibido", precio: 1 }), ValidationError, "prohibido");
    await assertRejects(() => products.query({ pageSize: 500 }), ValidationError, "Máximo 100");
    await assertRejects(() => products.list({ state: { bloqueado: true } }), ValidationError, "mantenimiento");
    await assertRejects(async () => {
      for await (const _ of products.stream("list", undefined, { state: { bloqueado: true } })) { /* */ }
    }, ValidationError, "mantenimiento");
  } finally {
    await db.destroy();
  }
});
