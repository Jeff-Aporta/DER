/**
 * mide-salida.ts — el COSTE de validar la SALIDA (el Zod derivado de las columnas y las relaciones).
 *
 *   deno task medir:salida                → 1000 filas y TRES relaciones, en SQLite en memoria
 *   deno task medir:salida -- --filas 5000
 *
 * Mide la misma consulta (las 1000 filas con sus tres relaciones) con la validación puesta y quitada: así se ve
 * lo que cuesta el Zod y lo que cuesta el SQL. El número medido va anotado en la hoja de la validación
 * (`docs/030-Controllers/010-Controllers.md`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 */
import { autoincrement, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { defineEntity, defineSchema, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

// ------------------------------------------------------------------ dominio de la medición

const CategoriaSchema = defineSchema({
  columns: {
    idcategoria: { type: "int", pk, autoincrement },
    nombre: { type: "string" },
  },
});
const EtiquetaSchema = defineSchema({
  columns: {
    idetiqueta: { type: "int", pk, autoincrement },
    idproducto: { type: "int" },
    texto: { type: "string" },
  },
});
const PrecioSchema = defineSchema({
  columns: {
    idprecio: { type: "int", pk, autoincrement },
    idproducto: { type: "int" },
    monto: { type: "float" },
  },
});
const ProductoSchema = defineSchema({
  columns: {
    idproducto: { type: "int", pk, autoincrement },
    nombre: { type: "string" },
    precio: { type: "float" },
    activo: { type: "bool" },
    creado: { type: "datetime" },
    idcategoria: { type: "int" },
  },
  relations: {
    categoria: { kind: "one", target: "medir.categoria", on: { idcategoria: "idcategoria" } },
    etiquetas: { kind: "many", target: "medir.etiqueta", on: { idproducto: "idproducto" } },
    precios: { kind: "many", target: "medir.precio", on: { idproducto: "idproducto" } },
  },
});
class Categoria extends pojoOf(CategoriaSchema) {}
class Etiqueta extends pojoOf(EtiquetaSchema) {}
class Precio extends pojoOf(PrecioSchema) {}
class Producto extends pojoOf(ProductoSchema) {
  declare categoria: Categoria | null;
  declare etiquetas: Etiqueta[];
  declare precios: Precio[];
}
const CategoriaEntity = defineEntity({ pojo: Categoria, name: "medir.categoria", singular: "categoria", plural: "medir-categorias" });
const EtiquetaEntity = defineEntity({ pojo: Etiqueta, name: "medir.etiqueta", singular: "etiqueta", plural: "medir-etiquetas" });
const PrecioEntity = defineEntity({ pojo: Precio, name: "medir.precio", singular: "precio", plural: "medir-precios" });
const ProductoEntity = defineEntity({ pojo: Producto, name: "medir.producto", singular: "producto", plural: "medir-productos" });

/** Las filas que se miden (por defecto 1000). */
function filasPedidas(): number {
  const i = Deno.args.indexOf("--filas");
  const v = i >= 0 ? Number(Deno.args[i + 1]) : 1000;
  return Number.isFinite(v) && v > 0 ? Math.trunc(v) : 1000;
}

/** La escena: `filas` productos con sus tres relaciones. */
async function escena(filas: number, validarSalida: "estricto" | "off") {
  const db = sqliteDatabase(":memory:");
  const categorias = new ServerController(CategoriaEntity, { db, table: "medir_categorias" });
  const etiquetas = new ServerController(EtiquetaEntity, { db, table: "medir_etiquetas" });
  const precios = new ServerController(PrecioEntity, { db, table: "medir_precios" });
  const productos = new ServerController(ProductoEntity, { db, table: "medir_productos", validarSalida });
  await db.seed();
  const categoria = await categorias.post({ nombre: "Bebidas" });
  for (let i = 0; i < filas; i++) {
    const p = await productos.post({ nombre: `Producto ${i}`, precio: i + 0.5, activo: i % 2 === 0, idcategoria: categoria.idcategoria });
    await etiquetas.post({ idproducto: p.idproducto, texto: `etiqueta ${i}` });
    await precios.post({ idproducto: p.idproducto, monto: i + 0.5 });
  }
  return { db, productos };
}

/** La consulta medida: las filas con sus tres relaciones (todas, en una página). */
function consulta(productos: ServerController<Producto>, filas: number) {
  return productos.query({ pageSize: filas, include: { categoria: true, etiquetas: true, precios: true } });
}

/** La media de las corridas (en milisegundos). */
function media(valores: number[]): number {   return valores.reduce((a, b) => a + b, 0) / valores.length; }

/** El programa: mide con la validación puesta y quitada y lo dice. */
async function main(): Promise<number> {
  const filas = filasPedidas();
  const conValidacion = await escena(filas, "estricto");
  const sinValidacion = await escena(filas, "off");
  const corridas: number[] = [];
  const corridasSin: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    const filasCon = await consulta(conValidacion.productos, filas);
    const t1 = performance.now();
    const filasSin = await consulta(sinValidacion.productos, filas);
    const t2 = performance.now();
    if (filasCon.length !== filas || filasSin.length !== filas) {
      console.error(`La consulta devolvió ${filasCon.length}/${filasSin.length} filas (se esperaban ${filas})`);
      return 1;
    }
    corridas.push(t1 - t0);
    corridasSin.push(t2 - t1);
  }
  const con = media(corridas);
  const sin = media(corridasSin);
  console.log(`filas: ${filas} · relaciones: 3 (1:1 + 1:n + 1:n)`);
  console.log(`con validación: ${con.toFixed(1)} ms`);
  console.log(`sin validación: ${sin.toFixed(1)} ms`);
  console.log(`coste del Zod: ${(con - sin).toFixed(1)} ms (${con.toFixed(1)} ms por ${filas} filas)`);
  await conValidacion.db.destroy();
  await sinValidacion.db.destroy();
  return 0;
}

if (import.meta.main) {
  const codigo = await main();
  Deno.exit(codigo);
}
