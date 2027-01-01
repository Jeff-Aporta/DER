// @contexto agents/skills/asistente.md
/**
 * probar-asistente.ts — ¿funciona en ESTE equipo el asistente de las apps (dsh + OpenRouter gratis + MCP de DER + JWT)?
 *
 * Monta un API en memoria con su MCP y dos personas: una con permiso y otra con un permiso que no vale. Comprueba que la primera obtiene
 * la respuesta correcta y que proponer un cambio NO lo ejecuta, y que la segunda no consigue nada. No toca ninguna base del equipo.
 *
 *   OPENROUTER_API_KEY=… [OPENROUTER_API_KEY_2=…] deno run -A agents/scripts/asistente/probar-asistente.ts [--confinado]
 *
 * Salida: una línea JSON. Código 0: funciona · 1: no funciona (con el motivo).
 */
import { z } from "zod";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { defineEntity, defineSchema } from "@Jeff-Aporta/DER/src/01-objects/index.ts";
import { autoincrement, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { createRouter, createServer, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { AsistenteController } from "@Jeff-Aporta/DER/src/02-controllers/asistente/index.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

const inicio = Date.now();
const jwt = crypto.randomUUID();
const producto = defineEntity({
  schema: defineSchema({ columns: { iproducto: { type: "int", pk, autoincrement, listar }, nombre: { type: "string", length: 100, nullable: false, listar }, precio: { type: "float", listar } } }),
  singular: "producto",
  plural: "productos",
});
const db = sqliteDatabase();
const productos = new ServerController(producto, { db });
const mcp = createServer(mcpServer, { db, cfg: { fichas: { productos_crear: { resumen: "Crear el producto {nombre}" } } } });
const router = createRouter([productos], { basePath: "/api", plugins: [mcp] });
registry.secure({ extract: (req) => req.headers.get("authorization") === `Bearer ${jwt}` ? { id: "ana", claims: {} } : null, protected: (info) => info !== null });
await router.seed();
await productos.postList([{ nombre: "Café", precio: 137 }]);

// `--confinado`: con el dsh aislado de los servidores, como en producción.
const confinado = Deno.args.includes("--confinado");
if (confinado) Deno.mkdirSync("/var/cache/asistentes-der", { recursive: true });
const casa = confinado ? "/var/cache/asistentes-der/prueba" : Deno.makeTempDirSync({ prefix: "asistente-" });
const asistente = new AsistenteController({
  nombre: "prueba",
  instrucciones: "Ayudas con los productos de una tienda.",
  mcp: (r) => router.fetch(r),
  llaves: [Deno.env.get("OPENROUTER_API_KEY") ?? "", Deno.env.get("OPENROUTER_API_KEY_2") ?? ""],
  capacidades: ["productos_listar", "productos_crear"],
  carpeta: casa,
  ...(confinado ? { dsh: ["/opt/asistentes/dsh-confinado.sh"] } : {}),
});
const salida: Record<string, unknown> = { ok: false, llaves: asistente.cfg.llaves.length };
try {
  salida["llavesConCupo"] = (await asistente.llaves()).length;
  let doble = 0;
  const entrega = { nombre: "entregar", descripcion: "Entrega el resultado.", entrada: z.object({ doble: z.number() }), recibe: (d: unknown) => { doble = (d as { doble: number }).doble; } };
  const mensaje = "Paso 1. Lee los productos con la herramienta productos_listar. Paso 2. Multiplica por dos el precio del Café. Paso 3. Entrégalo con la herramienta entregar. Paso 4. Contesta solo: LISTO";
  const leyo = await asistente.pide({ mensaje, sesion: jwt, entrega });
  if (!leyo.herramientas.includes("productos_listar") || doble !== 274) throw new Error(`Leyó mal: entregó ${doble}`);
  salida["modelo"] = leyo.modelo;
  salida["leer"] = true;

  const propuso = await asistente.pide({ mensaje: 'Crea un producto con la herramienta productos_crear: nombre "Té", precio 9.', sesion: jwt });
  const nombres = JSON.stringify(await productos.query({}));
  if (!propuso.propuestas.length || nombres.includes("Té")) throw new Error(propuso.propuestas.length ? "Cambió un dato sin aprobación" : "No propuso el cambio");
  salida["proponerSinEjecutar"] = true;

  doble = 0;
  const sinPermiso = await asistente.pide({ mensaje: "Usa la herramienta productos_listar y dime los precios.", sesion: "permiso-falso" }).then((r) => r.herramientas.length, () => 0);
  if (sinPermiso) throw new Error("Leyó datos sin permiso");
  Object.assign(salida, { sinPermisoNoPuede: true, ok: true });
} catch (e) {
  salida["error"] = (e instanceof Error ? e.message : String(e)).slice(0, 500);
}
salida["segundos"] = Math.round((Date.now() - inicio) / 1000);
console.log(JSON.stringify(salida));
await asistente.apaga().catch(() => {});
try { Deno.removeSync(casa, { recursive: true }); } catch { /* Windows tarda en soltarla */ }
Deno.exit(salida["ok"] ? 0 : 1);
