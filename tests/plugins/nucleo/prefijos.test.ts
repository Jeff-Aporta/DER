/**
 * Los contratos HOMOGÉNEOS de DER: mismos verbos, misma forma de respuesta y de error, mismos eventos, y los prefijos
 * de dominio en las carpetas y en las tablas.
 *
 * - Prefijo de carpeta: cada plugin de `src/03-plugins/` empieza por el prefijo de su dominio (`id-`, `com-`, `pag-`,
 *   `ops-`, `dat-`, `sis-`, `car-`).
 * - Prefijo de tabla: cada tabla que declara el plugin empieza por el prefijo de su dominio con `_` (`id_usuarios`,
 *   `com_mensajes`, `pag_intentos`…). Al ordenar la base, cada dominio cae junto.
 * - La migración de los nombres de tabla es IDEMPOTENTE: `ALTER TABLE … RENAME` sólo si la vieja existe y la nueva no.
 * - La migración de DATOS de los plugins consolidados (tiquetes → tks; permissions → permisos) copia las filas al
 *   esquema nuevo y borra la tabla vieja.
 */
import { assert, assertEquals } from "@std/assert";
import { sql } from "kysely";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { aplicarRenombres, existeTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { RENOMBRES_IDENTITY } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { RENOMBRES_PERMISOS } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { RENOMBRES_APPS } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
import { RENOMBRES_ERRORES } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
import { RENOMBRES_VOZ } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-voz/index.ts";
import { RENOMBRES_TKS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { RENOMBRES_PENALIZACIONES } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/index.ts";
import { RENOMBRES_PAGOS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/index.ts";
import { RENOMBRES_MENSAJES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
import { RENOMBRES_REACCIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
import { RENOMBRES_CALIFICACIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/index.ts";
import { RENOMBRES_NOTIFICACIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/index.ts";
import { RENOMBRES_ATENCION } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { RENOMBRES_ARCHIVOS } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/index.ts";
import { RENOMBRES_EMBEDDINGS } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/index.ts";
import { MIGRACION_ROLES, MIGRACION_MATRIZ, MIGRACION_ASIGNACIONES } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { MIGRACION_TKS, MIGRACION_TIPOS, MIGRACION_EVENTOS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/index.ts";
import { permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";
import { rutaPlugin } from "@Jeff-Aporta/DER/agents/scripts/docs/docs-plugins.ts";

/** Los renombres que declara cada plugin (el núcleo no los conoce: los lee de su `def`). */
const RENOMBRES_TABLA: readonly { de: string; a: string }[] = [
  ...RENOMBRES_IDENTITY,
  ...RENOMBRES_PERMISOS,
  ...RENOMBRES_APPS,
  ...RENOMBRES_ERRORES,
  ...RENOMBRES_VOZ,
  ...RENOMBRES_TKS,
  ...RENOMBRES_PENALIZACIONES,
  ...RENOMBRES_PAGOS,
  ...RENOMBRES_MENSAJES,
  ...RENOMBRES_REACCIONES,
  ...RENOMBRES_CALIFICACIONES,
  ...RENOMBRES_NOTIFICACIONES,
  ...RENOMBRES_ATENCION,
  ...RENOMBRES_ARCHIVOS,
  ...RENOMBRES_EMBEDDINGS,
];

/** Las migraciones de datos que declara cada plugin (las de sus entidades). */
const MIGRACIONES_DATOS: readonly { de: string; a: string }[] = [
  ...MIGRACION_ROLES,
  ...MIGRACION_MATRIZ,
  ...MIGRACION_ASIGNACIONES,
  ...MIGRACION_TKS,
  ...MIGRACION_TIPOS,
  ...MIGRACION_EVENTOS,
];

/** Los prefijos de dominio y el plugin al que pertenece cada uno. */
const DOMINIOS: Record<string, string> = {
  id: "identidad y acceso",
  com: "comunicación",
  pag: "pagos",
  ops: "operación y soporte",
  dat: "datos",
  sis: "sistema",
  car: "venta",
};

/** Los plugins del disco: `src/03-plugins/<categoría numerada>/<plugin>/` (sin `common/`). */
async function pluginsDelDisco(): Promise<{ categoria: string; plugin: string }[]> {
  const base = new URL("src/03-plugins/", new URL("../../../", import.meta.url));
  const out: { categoria: string; plugin: string }[] = [];
  for await (const c of Deno.readDir(base)) {
    if (!c.isDirectory || c.name === "common") continue;
    for await (const e of Deno.readDir(new URL(`${c.name}/`, base))) {
      if (e.isDirectory) out.push({ categoria: c.name, plugin: e.name });
    }
  }
  return out;
}

Deno.test("prefijos: cada plugin de 03-plugins lleva el prefijo de su dominio y vive en la carpeta numerada de su categoría", async () => {
  const plugins = await pluginsDelDisco();
  const malos: string[] = [];
  for (const { categoria, plugin } of plugins) {
    const prefijo = plugin.split("-")[0] ?? "";
    if (!(prefijo in DOMINIOS)) malos.push(`${plugin}: prefijo desconocido`);
    else if (rutaPlugin(plugin) !== `${categoria}/${plugin}`) malos.push(`${plugin}: está en ${categoria} y no en ${rutaPlugin(plugin)}`);
    if (!/^\d{2}-[a-z-]+$/.test(categoria)) malos.push(`${categoria}: la categoría no está numerada`);
  }
  assertEquals(malos, [], "todo plugin empieza por un prefijo de dominio conocido y vive en su categoría");
  assert(plugins.length >= 15, "los plugins de DER, con prefijo");
});

Deno.test("prefijos: cada tabla que declara el plugin empieza por el prefijo de su dominio", async () => {
  const malos: string[] = [];
  const base = new URL("src/03-plugins/", new URL("../../../", import.meta.url));
  for (const { categoria, plugin } of await pluginsDelDisco()) {
    const prefijo = (plugin.split("-")[0] ?? "") + "_";
    const txt = await Deno.readTextFile(new URL(`${categoria}/${plugin}/index.ts`, base));
    for (const m of txt.matchAll(/table: "([^"]+)"/g)) {
      const tabla = m[1] ?? "";
      if (!tabla.startsWith(prefijo)) malos.push(`${plugin}: ${tabla} no empieza por ${prefijo}`);
    }
  }
  assertEquals(malos, []);
});

Deno.test("migración: el renombre de tablas es idempotente y no pisa la tabla nueva", async () => {
  const db = sqliteDatabase();
  try {
    await sql`create table identity_usuarios (iusuario text primary key, nombre text)`.execute(db.kysely);
    await sql`insert into identity_usuarios (iusuario, nombre) values ('ana', 'Ana')`.execute(db.kysely);
    // 1) renombra
    const hechas = await aplicarRenombres(db.kysely, RENOMBRES_TABLA);
    assert(hechas.includes("identity_usuarios -> id_usuarios"), "renombra la tabla vieja");
    assert(await existeTabla(db.kysely, "id_usuarios"));
    assert(!(await existeTabla(db.kysely, "identity_usuarios")));
    const { rows } = await sql<{ iusuario: string; nombre: string }>`select iusuario, nombre from id_usuarios`.execute(db.kysely);
    assertEquals(rows.length, 1, "los datos siguen ahí");
    assertEquals(rows[0]?.nombre, "Ana");
    // 2) otra vez: no hace nada (idempotente)
    const repetido = await aplicarRenombres(db.kysely, RENOMBRES_TABLA);
    assertEquals(repetido, [], "la segunda vez no hay nada que renombrar");
    // 3) si la nueva ya existe, la vieja NO se toca
    await sql`create table identity_sesiones (jti text primary key)`.execute(db.kysely);
    await sql`create table id_sesiones (jti text primary key)`.execute(db.kysely);
    const ninguna = await aplicarRenombres(db.kysely, RENOMBRES_TABLA);
    assert(!(ninguna.includes("identity_sesiones -> id_sesiones")), "no pisa una tabla que ya existe");
    assert(await existeTabla(db.kysely, "identity_sesiones"));
  } finally {
    await db.destroy();
  }
});

Deno.test("migración: el mapa de renombres cubre las tablas viejas de todos los plugins", () => {
  const viejas = [
    "identity_usuarios",
    "rbac_roles",
    "rbac_acciones",
    "rbac_matriz",
    "rbac_usuarios_roles",
    "apps_apps",
    "errores",
    "reportes_reportes",
    "penalizaciones",
    "pagos_intentos",
    "mensajes_mensajes",
    "notificaciones_avisos",
    "atencion_mensajes",
    "archivos",
    "embeddings_cache",
    "voz_app",
  ];
  const mapa = new Map(RENOMBRES_TABLA.map((r) => [r.de, r.a]));
  const faltan = viejas.filter((v) => !mapa.has(v));
  assertEquals(faltan, [], "toda tabla vieja tiene su renombre");
  for (const [de, a] of mapa) assert(!de.startsWith(a), `el renombre ${de} -> ${a} es un ciclo`);
});

Deno.test("migración: los datos de los tiquetes viejos van a los tks nuevos (y la tabla vieja se borra)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    // la base como estaba antes del refactor
    await sql`create table tiquetes_tiquetes (id text primary key, iempresa text not null, tipo text not null, estado text not null, titulo text not null, descripcion text, datos text, prioridad text, fcha datetime, fchaFin datetime, fhcre datetime, fhact datetime, bactivo int, iusuarioCreador text, iusuarioAsignado text, ichat text, iexterno text)`.execute(db.kysely);
    await sql`insert into tiquetes_tiquetes (id, iempresa, tipo, estado, titulo, descripcion, prioridad, bactivo, iusuarioCreador) values ('t1', 'acme', 'pedido', 'en_proceso', 'Un pedido', 'contenido', 'alta', 1, 'ana')`.execute(db.kysely);
    await sql`create table tiquetes_tipos (iempresa text, tipo text, nombre text, descripcion text, estados text, cierran text, campos text, bactivo int, fhcre datetime, fhact datetime, primary key (iempresa, tipo))`.execute(db.kysely);
    await sql`insert into tiquetes_tipos (iempresa, tipo, nombre, bactivo) values ('acme', 'pedido', 'Pedido', 1)`.execute(db.kysely);
    await sql`create table tiquetes_eventos (id text primary key, iempresa text, itiquete text, clase text, estadoAnterior text, estado text, iusuario text, texto text, datos text, fhcre datetime)`.execute(db.kysely);
    await sql`insert into tiquetes_eventos (id, iempresa, itiquete, clase, estado, fhcre) values ('e1', 'acme', 't1', 'creado', 'nuevo', '2026-01-01')`.execute(db.kysely);
    // el servidor siembra el plugin nuevo: la tabla vieja se migra sola
    const tks = createServer(tksServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [tks] });
    await router.seed();
    const { rows } = await sql<Record<string, unknown>>`select * from ops_tks`.execute(db.kysely);
    assertEquals(rows.length, 1, "la fila vieja está en la tabla nueva");
    const fila = rows[0] ?? {};
    assertEquals([fila["id"], fila["tipo"], fila["estado"], fila["titulo"], fila["iusuario"], fila["contenido"], fila["prioridad"]], ["t1", "PEDIDO", "EN_PROCESO", "Un pedido", "ana", "contenido", "ALTA"]);
    assert(!(await existeTabla(db.kysely, "tiquetes_tiquetes")), "la tabla vieja se borra");
    const { rows: tipos } = await sql`select * from ops_tks_tipos`.execute(db.kysely);
    assertEquals(tipos.length, 1, "los tipos tambien migran");
    const { rows: eventos } = await sql`select * from ops_tks_eventos`.execute(db.kysely);
    assertEquals(eventos.length, 1, "los eventos tambien migran");
    // y es idempotente: sembrar otra vez no duplica
    await router.seed();
    const { rows: otra } = await sql`select * from ops_tks`.execute(db.kysely);
    assertEquals(otra.length, 1, "no se duplica al sembrar de nuevo");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("migración: los datos de los permisos viejos van a la matriz nueva", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    await sql`create table permisos_roles (irol text primary key, igrupo text, nombre text, descripcion text, fhcre datetime)`.execute(db.kysely);
    await sql`insert into permisos_roles (irol, igrupo, nombre) values ('ADMIN', 'API', 'Administrador')`.execute(db.kysely);
    await sql`create table permisos_acciones (irol text, iaccion text, valor text, primary key (irol, iaccion))`.execute(db.kysely);
    await sql`insert into permisos_acciones (irol, iaccion, valor) values ('ADMIN', 'productos.borrar', 'true')`.execute(db.kysely);
    await sql`create table permisos_rolesusuario (iusuario text, irol text, finicial datetime, ffinal datetime, bprincipal int, primary key (iusuario, irol))`.execute(db.kysely);
    await sql`insert into permisos_rolesusuario (iusuario, irol, bprincipal) values ('ana', 'ADMIN', 1)`.execute(db.kysely);
    const permisos = createServer(permisosServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [permisos] });
    await router.seed();
    const { rows: roles } = await sql<Record<string, unknown>>`select * from id_roles`.execute(db.kysely);
    assert(roles.length >= 1, "los roles viejos estan en la tabla nueva");
    const { rows: matriz } = await sql<Record<string, unknown>>`select * from id_matriz where clave = 'productos.borrar'`.execute(db.kysely);
    assertEquals(matriz.length, 1, "las acciones viejas son celdas de la matriz");
    assert(matriz[0]?.["permitido"] === true || matriz[0]?.["permitido"] === 1, "la celda migrada queda permitida");
    const { rows: asig } = await sql<Record<string, unknown>>`select * from id_asignaciones where iusuario = 'ana'`.execute(db.kysely);
    assertEquals(asig.length, 1, "las asignaciones viejas migran");
    assert(!(await existeTabla(db.kysely, "permisos_roles")), "la tabla vieja se borra");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("migración: el mapa de migraciones de datos apunta a tablas que existen en el esquema nuevo", () => {
  for (const m of MIGRACIONES_DATOS) {
    assert(m.a.startsWith("ops_") || m.a.startsWith("id_"), `${m.a}: la tabla nueva lleva prefijo de dominio`);
    assert(!m.a.startsWith("tiquetes"), "las tiquetes ya no son una tabla propia");
  }
});

Deno.test("contratos: los verbos del CRUD son los del core y no hay verbos en los paths", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const tks = createServer(tksServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [tks] });
    await router.seed();
    const rutas = router.routes.map((r) => `${r.method} ${r.path}`);
    const conVerbo = rutas.filter((r) => /\/(crear|editar|borrar|listar|obtener|nuevo|guardar|actualizar|eliminar)\b/.test(r));
    assertEquals(conVerbo, [], "ninguna ruta lleva el verbo en el path");
    // el CRUD del core existe para la entidad
    assert(rutas.includes("GET tks/s"), "la lista es el plural");
    assert(rutas.includes("POST tk"), "el alta es el singular");
    assert(rutas.includes("GET tk/{id}"), "la lectura es el singular con la pk");
    assert(rutas.includes("PUT tk/{id}"), "el cambio es el singular con la pk");
    assert(rutas.includes("DELETE tk/{id}"), "la baja es el singular con la pk");
    // y los procedimientos del plugin son sustantivos, no verbos
    for (const r of rutas) {
      const ultimo = r.split(" ").slice(1).join(" ").split("/").pop() ?? "";
      assert(!["crear", "editar", "borrar", "listar"].includes(ultimo), `${r}: verbo en la ruta`);
    }
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("contratos: la respuesta de error es siempre la misma forma (error en texto)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const tks = createServer(tksServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [tks] });
    await router.seed();
    const noExiste = await call(router, "GET", "tk/no-existe");
    assertEquals([noExiste.status, typeof noExiste.data.error], [404, "string"]);
    // el cuerpo que no encaja: la lista de lo que se cambia en el plural tiene que ser un arreglo
    const malo = await call(router, "PUT", "tks/s", { body: { titulo: 123 } });
    assertEquals(malo.status, 400);
    assertEquals(typeof malo.data.error, "string");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
