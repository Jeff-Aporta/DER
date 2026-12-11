/**
 * Migraciones de esquema: el paso que hace que un consumidor que sube de SHA NO pierda datos.
 *
 * Hay dos clases:
 *
 * 1. **Renombre** (`ALTER TABLE … RENAME`): la tabla nueva tiene las MISMAS columnas que la vieja, solo cambia el
 *    nombre (por el prefijo de dominio). Es idempotente: si la vieja no existe, no hace nada; si la nueva ya
 *    existe, tampoco (la vieja se descarta a mano, nunca se pisa la nueva). Cada renombre queda **registrado**
 *    en `sis_migracion_estado` (estado previo: tabla vieja, tabla nueva y nº de filas) y se puede **revertir**
 *    con `revertirRenombres`.
 * 2. **Migración de datos**: la tabla nueva tiene otro ESQUEMA (el plugin se consolidó). Se crea la tabla nueva con
 *    el esquema actual, se copian las filas con el mapeo de columnas y se borra la vieja.
 *
 * El renombre lo aplica el ROUTER antes de sembrar (`aplicarRenombres`); la migración de datos la aplica el
 * CONTROLLER de la tabla nueva, que es quien sabe su esquema (`migrarDatos`).
 *
 * ```ts
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos] });
 * await router.seed();   // renombra lo viejo y migra los datos antes de crear el esquema nuevo
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import type { Kysely } from "kysely";
import { sql } from "kysely";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { registeredControllers } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import { sequenceOf } from "@Jeff-Aporta/DER/src/00-common/secuencias.ts";
import type { EstadoMigracion, MigracionB36, MigracionDatos, RenombreTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/**
 * Los renombres de tabla (idempotentes). El prefijo de dominio entra en el nombre de TODAS las tablas, así que al
 * ordenar la base los datos de un dominio quedan juntos.
 */
export const RENOMBRES_TABLA: readonly RenombreTabla[] = [
  { de: "identity_usuarios", a: "id_usuarios" },
  { de: "identity_sesiones", a: "id_sesiones" },
  { de: "identity_intentos", a: "id_intentos" },
  { de: "identity_eventos", a: "id_eventos" },
  { de: "rbac_roles", a: "id_roles" },
  { de: "rbac_acciones", a: "id_acciones" },
  { de: "rbac_matriz", a: "id_matriz" },
  { de: "rbac_usuarios_roles", a: "id_asignaciones" },
  { de: "apps_apps", a: "sis_apps" },
  { de: "penalizaciones", a: "ops_penalizaciones" },
  { de: "errores", a: "ops_errores" },
  { de: "ops_errores", a: "sis_errores" },
  { de: "reportes_reportes", a: "ops_reportes" },
  { de: "pagos_intentos", a: "pag_intentos" },
  { de: "pagos_eventos", a: "pag_eventos" },
  { de: "mensajes_mensajes", a: "com_mensajes" },
  { de: "mensajes_adjuntos", a: "com_adjuntos" },
  { de: "reacciones_reacciones", a: "com_reacciones" },
  { de: "calificaciones_calificaciones", a: "com_calificaciones" },
  { de: "notificaciones_notificaciones", a: "com_notificaciones" },
  { de: "notificaciones_lecturas", a: "com_lecturas" },
  { de: "notificaciones_suscripciones", a: "com_suscripciones" },
  { de: "notificaciones_avisos", a: "com_avisos" },
  { de: "notificaciones_preferencias", a: "com_preferencias" },
  { de: "atencion_canales", a: "com_atencion_canales" },
  { de: "atencion_clientes", a: "com_atencion_clientes" },
  { de: "atencion_chats", a: "com_atencion_chats" },
  { de: "atencion_mensajes", a: "com_atencion_mensajes" },
  { de: "atencion_borradores", a: "com_atencion_borradores" },
  { de: "atencion_entrenamientos", a: "com_atencion_entrenamientos" },
  { de: "atencion_calificaciones", a: "com_atencion_calificaciones" },
  { de: "der_canal_mensajes", a: "canal_ref_mensajes" },
  { de: "der_canal_reacciones", a: "canal_ref_reacciones" },
  { de: "der_canal_adjuntos", a: "canal_ref_adjuntos" },
  { de: "com_canal_mensajes", a: "canal_ref_mensajes" },
  { de: "com_canal_reacciones", a: "canal_ref_reacciones" },
  { de: "com_canal_adjuntos", a: "canal_ref_adjuntos" },
  { de: "com_canal_vps_canales", a: "canal_canales" },
  { de: "com_canal_vps_mensajes", a: "canal_mensajes" },
  { de: "com_canal_vps_reacciones", a: "canal_reacciones" },
  { de: "com_canal_vps_presencia", a: "canal_presencia" },
  { de: "com_canal_vps_adjuntos", a: "canal_adjuntos" },
  { de: "com_canal_vps_tunel", a: "canal_tunel" },
  { de: "archivos_carpetas", a: "dat_carpetas" },
  { de: "archivos", a: "dat_archivos" },
  { de: "embeddings_cache", a: "dat_embeddings_cache" },
  { de: "embeddings_proyecciones", a: "dat_embeddings_proyecciones" },
  { de: "embeddings_contadores", a: "dat_embeddings_contadores" },
  { de: "embeddings_cursores", a: "dat_embeddings_cursores" },
  { de: "embeddings_usuarios", a: "dat_embeddings_usuarios" },
  { de: "voz_app", a: "sis_voz_app" },
];

/** Los estados del tiquete viejo (minusculas) al estado del tablero (MAYUSCULAS). */
const ESTADOS_TK: Record<string, string> = {
  nuevo: "POR_HACER",
  asignado: "ASIGNADO",
  en_proceso: "EN_PROCESO",
  esperando: "EN_ESPERA",
  listo: "LISTO",
  entregado: "ENTREGADO",
  cerrado: "FINALIZADO",
  cancelado: "CANCELADO",
};

/** El estado viejo de un tiquete, al estado del tablero. */
function estadoNuevo(v: unknown): string {
  const s = String(v ?? "").trim().toUpperCase();
  return ESTADOS_TK[s.toLowerCase()] ?? (s || "POR_HACER");
}

/**
 * Las migraciones de DATOS: los plugins que se CONSOLIDARON (tiquetes → tks; permissions → permisos) no se renombran:
 * se copian las filas al esquema nuevo y se borra la tabla vieja.
 */
export const MIGRACIONES_DATOS: readonly MigracionDatos[] = [
  {
    de: "tiquetes_tiquetes",
    a: "ops_tks",
    copiar: (f) => ({
      id: f["id"],
      iempresa: f["iempresa"] ?? null,
      tipo: String(f["tipo"] ?? "general").toUpperCase(),
      estado: estadoNuevo(f["estado"]),
      titulo: f["titulo"] ?? null,
      contenido: f["descripcion"] ?? null,
      jtodo: null,
      datos: f["datos"] ?? null,
      prioridad: String(f["prioridad"] ?? "media").toUpperCase(),
      fcha: f["fcha"] ?? null,
      fchaFin: f["fchaFin"] ?? null,
      bfinalizado: f["estado"] === "cerrado" || f["estado"] === "cancelado" || f["estado"] === "entregado",
      fhcre: f["fhcre"] ?? null,
      fhact: f["fhact"] ?? null,
      bactivo: f["bactivo"] !== false,
      iusuario: f["iusuarioCreador"] ?? null,
      iusuarioAsignado: f["iusuarioAsignado"] ?? null,
      jasignados: null,
      ichat: f["ichat"] ?? null,
      iexterno: f["iexterno"] ?? null,
    }),
  },
  {
    de: "tks_tks",
    a: "ops_tks",
    copiar: (f) => ({
      id: f["itk"],
      iempresa: null,
      tipo: "GENERAL",
      estado: estadoNuevo(f["estado"]),
      titulo: f["proposito"] ?? null,
      contenido: f["requerimiento"] ?? null,
      jtodo: f["jtodo"] ?? null,
      datos: null,
      prioridad: "MEDIA",
      fcha: null,
      fchaFin: null,
      bfinalizado: f["bfinalizado"] === true,
      fhcre: f["fhcre"] ?? null,
      fhact: null,
      bactivo: f["bactivo"] !== false,
      iusuario: f["iusuario"] ?? null,
      iusuarioAsignado: null,
      jasignados: f["jasignados"] ?? null,
      ichat: null,
      iexterno: null,
    }),
  },
  {
    de: "tiquetes_tipos",
    a: "ops_tks_tipos",
    copiar: (f) => ({
      iempresa: f["iempresa"],
      tipo: f["tipo"],
      nombre: f["nombre"],
      descripcion: f["descripcion"] ?? null,
      estados: f["estados"] ?? null,
      cierran: f["cierran"] ?? null,
      campos: f["campos"] ?? null,
      bactivo: f["bactivo"] !== false,
      fhcre: f["fhcre"] ?? null,
      fhact: f["fhact"] ?? null,
    }),
  },
  {
    de: "tiquetes_eventos",
    a: "ops_tks_eventos",
    copiar: (f) => ({
      id: f["id"],
      iempresa: f["iempresa"] ?? null,
      itk: f["itiquete"],
      clase: f["clase"],
      estadoAnterior: f["estadoAnterior"] ?? null,
      estado: f["estado"] ?? null,
      iusuario: f["iusuario"] ?? null,
      texto: f["texto"] ?? null,
      datos: f["datos"] ?? null,
      fhcre: f["fhcre"] ?? null,
    }),
  },
  {
    de: "permisos_roles",
    a: "id_roles",
    copiar: (f) => ({
      irol: f["irol"],
      iempresa: null,
      grupo: f["igrupo"] ?? null,
      clave: f["irol"],
      nombre: f["nombre"],
      descripcion: null,
      etiqueta: null,
      nivel: 0,
      sistema: false,
      bactivo: f["bactivo"] !== false,
      fhcre: null,
    }),
  },
  {
    de: "permisos_acciones",
    a: "id_matriz",
    copiar: (f) => ({
      irol: f["irol"],
      clave: f["iaccion"],
      permitido: f["valor"] !== false,
    }),
  },
  {
    de: "permisos_rolesusuario",
    a: "id_asignaciones",
    copiar: (f) => ({
      iusuario: f["iusuario"],
      iempresa: "*",
      irol: f["irol"],
      fhcre: null,
      fhasigno: null,
      finicial: f["finicial"] ?? null,
      ffinal: f["ffinal"] ?? null,
      bprincipal: f["bprincipal"] === true,
    }),
  },
];

/** La migración de datos que PRODUCE la tabla `tabla` (si la hay). */
/** Las migraciones de datos que PRODUCEN la tabla `tabla` (puede haber mas de una fuente: `tks` y `tiquetes`). */
function migracionesDe(tabla: string): MigracionDatos[] {
  return MIGRACIONES_DATOS.filter((m) => m.a === tabla);
}


/** ¿Existe la tabla en esta base? */
export async function existeTabla(exec: Kysely<any>, tabla: string): Promise<boolean> {
  const tablas = await exec.introspection.getTables();
  return tablas.some((t) => t.name === tabla);
}

/**
 * Aplica los RENOMBRES: `ALTER TABLE vieja RENAME TO nueva`, sólo si la vieja existe y la nueva no. Idempotente:
 * llamarlo dos veces no hace nada la segunda vez, y si la nueva ya existe (base ya migrada) la vieja se deja como
 * está (nunca se pisa lo nuevo).
 *
 * Cada renombre queda **registrado** en `sis_migracion_estado` (estado previo: qué tabla era, cuál quedó y cuántas
 * filas tenía), para que la migración se pueda **revertir** con `revertirRenombres`.
 */
export async function aplicarRenombres(exec: Kysely<any>, renombres: readonly RenombreTabla[] = RENOMBRES_TABLA): Promise<string[]> {
  const hechas: string[] = [];
  for (const r of renombres) {
    if (r.de === r.a) continue;
    if (!(await existeTabla(exec, r.de))) continue;
    if (await existeTabla(exec, r.a)) continue;
    const filas = await contarFilas(exec, r.de);
    await sql`alter table ${sql.table(r.de)} rename to ${sql.table(r.a)}`.execute(exec);
    await registrarRenombre(exec, r.de, r.a, filas);
    hechas.push(`${r.de} -> ${r.a}`);
  }
  return hechas;
}

/** La tabla donde queda el ESTADO PREVIO de las migraciones (qué tabla era, cuál quedó y cuántas filas tenía). */
export const TABLA_ESTADO_MIGRACION = "sis_migracion_estado";

/** Crea la tabla del estado previo si no existe (tipos universales: `text` e `int`). */
async function asegurarTablaEstado(exec: Kysely<any>): Promise<void> {
  await sql`create table if not exists ${sql.table(TABLA_ESTADO_MIGRACION)} (id text primary key, fecha text not null, de text not null, a text not null, filas int not null)`.execute(exec);
}

/** Cuenta las filas de una tabla (0 si no existe). */
async function contarFilas(exec: Kysely<any>, tabla: string): Promise<number> {
  if (!(await existeTabla(exec, tabla))) return 0;
  const { rows } = await sql<{ n: number }>`select count(*) as ${sql.id("n")} from ${sql.table(tabla)}`.execute(exec);
  return Number(rows[0]?.n ?? 0);
}

/** Registra el estado previo de un renombre (para poder revertirlo). */
async function registrarRenombre(exec: Kysely<any>, de: string, a: string, filas: number): Promise<void> {
  await asegurarTablaEstado(exec);
  const id = `renombre:${de}->${a}`;
  await sql`delete from ${sql.table(TABLA_ESTADO_MIGRACION)} where ${sql.id("id")} = ${id}`.execute(exec);
  await sql`insert into ${sql.table(TABLA_ESTADO_MIGRACION)} (id, fecha, de, a, filas) values (${id}, ${new Date().toISOString()}, ${de}, ${a}, ${filas})`.execute(exec);
}

/** El estado previo registrado (los renombres hechos, del más reciente al más antiguo). */
export async function estadoMigraciones(exec: Kysely<any>): Promise<EstadoMigracion[]> {
  if (!(await existeTabla(exec, TABLA_ESTADO_MIGRACION))) return [];
  const { rows } = await sql<EstadoMigracion>`select * from ${sql.table(TABLA_ESTADO_MIGRACION)} order by ${sql.id("fecha")} desc`.execute(exec);
  return rows;
}

/**
 * REVIERTE los renombres registrados (del más reciente al más antiguo): la tabla nueva vuelve a llamarse como la
 * vieja. Es idempotente y no pisa nada: si el nombre viejo ya existe, el renombre se deja como está.
 */
export async function revertirRenombres(exec: Kysely<any>): Promise<string[]> {
  const hechas: string[] = [];
  for (const e of await estadoMigraciones(exec)) {
    if (!(await existeTabla(exec, e.a))) continue;
    if (await existeTabla(exec, e.de)) continue;
    await sql`alter table ${sql.table(e.a)} rename to ${sql.table(e.de)}`.execute(exec);
    await sql`delete from ${sql.table(TABLA_ESTADO_MIGRACION)} where ${sql.id("id")} = ${e.id}`.execute(exec);
    hechas.push(`${e.a} -> ${e.de}`);
  }
  return hechas;
}

/**
 * Copia los datos de la tabla vieja a la nueva (que el controller ya creó con su esquema) y borra la vieja.
 * La copia va fila a fila con el mapeo de la migración; las columnas que el mapeo no menciona se dejan a null.
 */
export async function migrarDatos(ctrl: ServerController<any>, vieja: string, exec: Kysely<any> = ctrl.db.kysely): Promise<number> {
  const migracion = migracionesDe(ctrl.table).find((m) => m.de === vieja);
  if (!migracion) return 0;
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(vieja)}`.execute(exec);
  let copiadas = 0;
  for (const fila of rows) {
    const datos = migracion.copiar(fila);
    await ctrl.post(ctrl.pojo(datos));
    copiadas++;
  }
  await sql`drop table ${sql.table(vieja)}`.execute(exec);
  return copiadas;
}


/** Las tablas VIEJAS de las que hay que migrar los datos a esta (si existen y la nueva todavia no). */
export async function tablasViejasDe(ctrl: ServerController<any>, exec: Kysely<any> = ctrl.db.kysely): Promise<string[]> {
  const migraciones = migracionesDe(ctrl.table);
  if (!migraciones.length) return [];
  if (await existeTabla(exec, ctrl.table)) return [];
  const viejas: string[] = [];
  for (const m of migraciones) if (await existeTabla(exec, m.de)) viejas.push(m.de);
  return viejas;
}


// ===================================================================================== migración de pk a base 36

/** ¿El tipo declarado de la columna es de texto? */
function esTexto(tipo: string | undefined): boolean {
  if (!tipo) return false;
  const t = tipo.toLowerCase();
  return t.includes("text") || t.includes("char");
}

/** El DDL de una tabla en SQLite (`sqlite_master.sql`): `null` si no existe. */
async function ddlDeTabla(exec: Kysely<any>, tabla: string): Promise<string | null> {
  const { rows } = await sql<{ sql: string | null }>`select sql from sqlite_master where type = 'table' and name = ${tabla}`.execute(exec);
  return rows[0]?.sql ?? null;
}

/** Cambia en el DDL el tipo declarado de una columna (`iproducto integer` → `iproducto text`). */
function tiparColumna(ddl: string, col: string, tipo: string): string {
  const re = new RegExp(`(\\b${col}\\s+)([A-Za-z]+)`, "i");
  return ddl.replace(re, `$1${tipo}`);
}

/** Quita el `autoincrement` de un DDL de SQLite: sólo es válido en una `integer primary key`. */
function sinAutoincrement(ddl: string): string { return ddl.replace(/\s+autoincrement\b/gi, ""); }

/** Cambia en el DDL el nombre de la tabla (sólo la primera mención: la de la creación). */
function renombrarEnDdl(ddl: string, de: string, a: string): string {
  const i = ddl.search(/create\s+table/i);
  if (i < 0) return ddl;
  const j = ddl.slice(i).search(new RegExp(`\\b${de}\\b`, "i"));
  if (j < 0) return ddl;
  const pos = i + j;
  return ddl.slice(0, pos) + a + ddl.slice(pos + de.length);
}

/** Los nombres de las columnas de una tabla (introspección). */
async function columnasDe(exec: Kysely<any>, tabla: string): Promise<string[]> {
  const tablas = await exec.introspection.getTables();
  const t = tablas.find((x) => x.name === tabla);
  return t ? t.columns.map((c) => c.name) : [];
}

/** El tipo declarado de una columna (`undefined` si la tabla no existe). */
async function tipoDeColumna(exec: Kysely<any>, tabla: string, col: string): Promise<string | undefined> {
  const tablas = await exec.introspection.getTables();
  const t = tablas.find((x) => x.name === tabla);
  return t?.columns.find((c) => c.name === col)?.dataType;
}

/**
 * Convierte una columna numérica en una columna de TEXTO con los ids en base 36 (`n` → `n.toString(36)`), con el
 * mapa de la conversión (valor viejo → valor nuevo). En PostgreSQL/MySQL/MSSQL cambia el tipo de la columna; en
 * SQLite/D1 (tipos dinámicos) RECREA la tabla, porque una columna `integer` guardaría `"10"` como número.
 */
async function convertirColumnaAB36(
  ctrl: ServerController<any>,
  campo: string,
  mapa: Map<string, string>,
  exec: Kysely<any>,
): Promise<number> {
  const tabla = ctrl.table;
  const col = ctrl.dbCol(campo);
  const motor = ctrl.engine.name;
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(tabla)}`.execute(exec);
  if (!rows.length) return 0;
  if (motor === "sqlite") return recrearTablaSqlite(ctrl, campo, mapa, exec);
  if (motor === "mysql") await sql.raw(`alter table ${tabla} modify column ${col} text`).execute(exec);
  else if (motor === "mssql") await sql.raw(`alter table ${tabla} alter column ${col} nvarchar(400)`).execute(exec);
  else {
    // en PostgreSQL la columna puede tener el default de la secuencia (serial): se quita antes de cambiar el tipo
    try {
      await sql.raw(`alter table ${tabla} alter column ${col} drop default`).execute(exec);
    } catch {
      // la columna no tiene default: se sigue
    }
    await sql.raw(`alter table ${tabla} alter column ${col} type text using ${col}::text`).execute(exec);
  }
  for (const fila of rows) {
    const viejo = String(fila[col] ?? "");
    const nuevo = mapa.get(viejo);
    if (nuevo === undefined) continue;
    await sql`update ${sql.table(tabla)} set ${sql.id(col)} = ${nuevo} where ${sql.id(col)} = ${viejo}`.execute(exec);
  }
  return rows.length;
}

/**
 * Recrea una tabla de SQLite con la columna en TEXTO y los valores convertidos (SQLite no cambia el tipo de una
 * columna: hay que rehacer la tabla). Los índices de la tabla se pierden: los rehace el controller después.
 */
async function recrearTablaSqlite(
  ctrl: ServerController<any>,
  campo: string,
  mapa: Map<string, string>,
  exec: Kysely<any>,
): Promise<number> {
  const tabla = ctrl.table;
  const col = ctrl.dbCol(campo);
  const ddl = await ddlDeTabla(exec, tabla);
  if (!ddl) throw new Error(`migración b36: no se encuentra el DDL de "${tabla}"`);
  const tmp = `${tabla}_b36_tmp`;
  await sql.raw(`drop table if exists ${tmp}`).execute(exec);
  const nuevoDdl = sinAutoincrement(tiparColumna(renombrarEnDdl(ddl, tabla, tmp), col, "text"));
  await sql.raw(nuevoDdl).execute(exec);
  const cols = await columnasDe(exec, tabla);
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(tabla)}`.execute(exec);
  for (const fila of rows) {
    const viejo = String(fila[col] ?? "");
    const valor = mapa.get(viejo) ?? viejo;
    const columnas = sql.join(cols.map((c) => sql.id(c)));
    const valores = sql.join(cols.map((c) => (c === col ? sql`${valor}` : sql`${fila[c] ?? null}`)));
    await sql`insert into ${sql.table(tmp)} (${columnas}) values (${valores})`.execute(exec);
  }
  try {
    await sql.raw("pragma foreign_keys = off").execute(exec);
  } catch {
    // D1 no permite el pragma: se sigue (la migración es de una base ya existente)
  }
  await sql.raw(`drop table ${tabla}`).execute(exec);
  await sql.raw(`alter table ${tmp} rename to ${tabla}`).execute(exec);
  try {
    await sql.raw("pragma foreign_keys = on").execute(exec);
  } catch {
    // sin pragma no hay nada que restaurar
  }
  return rows.length;
}

/**
 * Las columnas FK que apuntan a la pk `campo` de esta entidad (en los controllers de la MISMA base): la tabla y el
 * campo local (el que guarda la referencia).
 */
function fksDePk(ctrl: ServerController<any>, campo: string): { tabla: string; campo: string }[] {
  const out: { tabla: string; campo: string }[] = [];
  for (const otro of registeredControllers()) {
    if (otro.db !== ctrl.db) continue;
    for (const [rel, def] of Object.entries(otro.entity.meta.relations)) {
      let destino: ServerController<any> | undefined;
      try {
        destino = otro.relationController(rel);
      } catch {
        continue;
      }
      if (!destino || destino.table !== ctrl.table) continue;
      // `on` va del padre al hijo: la llave es la columna del padre (la pk) y el valor la del hijo (la FK)
      const apunta = Object.entries(def.on).find(([padre]) => padre === campo);
      if (!apunta) continue;
      out.push({ tabla: otro.table, campo: apunta[1] });
    }
  }
  return out;
}

/**
 * MIGRA la pk de la entidad a base 36 (sin pérdida): el número `n` pasa a `n.toString(36)` (biyectivo: el mismo
 * número, otra base), las FKs que la apuntan siguen vivas y la secuencia continúa desde el máximo. Es IDEMPOTENTE:
 * si la tabla ya tiene la columna interna de la secuencia (la marca de la migración), no se vuelve a tocar.
 */
export async function migrarPkAB36(ctrl: ServerController<any>, exec: Kysely<any> = ctrl.db.kysely): Promise<MigracionB36> {
  const campo = ctrl.b36Field();
  const vacio: MigracionB36 = { tabla: ctrl.table, columna: ctrl.dbCol(campo ?? ""), filas: 0, cambiada: false };
  if (!campo) return vacio;
  if (!(await existeTabla(exec, ctrl.table))) return vacio;
  const interna = ctrl.b36Col(campo);
  const yaMigrada = (await columnasDe(exec, ctrl.table)).includes(interna);
  const tipo = await tipoDeColumna(exec, ctrl.table, ctrl.dbCol(campo));
  if (yaMigrada && esTexto(tipo)) {
    // ya está migrada: no se toca (ni se escribe: en cada arranque no hay escrituras)
    const maximo = await maximoB36(ctrl, exec);
    return { tabla: ctrl.table, columna: ctrl.dbCol(campo), filas: maximo, cambiada: false };
  }
  // el mapa: el número viejo → su id en base 36
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(ctrl.table)}`.execute(exec);
  const mapa = new Map<string, string>();
  let maximo = 0;
  for (const fila of rows) {
    const viejo = Number(fila[ctrl.dbCol(campo)]);
    if (!Number.isFinite(viejo)) continue;
    mapa.set(String(viejo), viejo.toString(36));
    if (viejo > maximo) maximo = viejo;
  }
  const col = ctrl.dbCol(campo);
  await convertirColumnaAB36(ctrl, campo, mapa, exec);
  // las FKs que la apuntan: los mismos números, en base 36
  for (const fk of fksDePk(ctrl, campo)) {
    const hijo = registeredControllers().find((c) => c.table === fk.tabla);
    if (!hijo) continue;
    await convertirColumnaAB36(hijo, fk.campo, mapa, exec);
  }
  // la columna interna con la secuencia numérica (el orden) y el relleno
  const columnas = await columnasDe(exec, ctrl.table);
  if (!columnas.includes(interna)) {
    await sql.raw(`alter table ${ctrl.table} add column ${interna} bigint`).execute(exec);
  }
  await rellenarSecuenciaB36(ctrl, exec);
  await ctrl.ensureSequences(exec);
  await avanzarSecuencia(ctrl, campo, maximo, exec);
  await ctrl.ensureIndexes(ctrl.resolvedIndexes(), exec);
  await ctrl.ensureIndexes(ctrl.requestedIndexes(), exec);
  return { tabla: ctrl.table, columna: col, filas: rows.length, cambiada: true };
}

/** Rellena la columna interna de la pk b36 con el número de su id en base 36. */
async function rellenarSecuenciaB36(ctrl: ServerController<any>, exec: Kysely<any>): Promise<void> {
  const campo = ctrl.b36Field();
  if (!campo) return;
  const col = ctrl.dbCol(campo);
  const interna = ctrl.b36Col(campo);
  const { rows } = await sql<{ v: unknown }>`select ${sql.id(col)} as ${sql.id("v")} from ${sql.table(ctrl.table)}`.execute(exec);
  for (const r of rows) {
    const n = typeof r.v === "number" ? r.v : parseInt(String(r.v), 36);
    if (!Number.isFinite(n)) continue;
    await sql`update ${sql.table(ctrl.table)} set ${sql.id(interna)} = ${n} where ${sql.id(col)} = ${r.v}`.execute(exec);
  }
}

/** El número mayor de la secuencia de una pk b36 (0 si no hay filas). */
async function maximoB36(ctrl: ServerController<any>, exec: Kysely<any>): Promise<number> {
  const campo = ctrl.b36Field();
  if (!campo) return 0;
  const { rows } = await sql<{ v: unknown }>`select ${sql.id(ctrl.dbCol(campo))} as ${sql.id("v")} from ${sql.table(ctrl.table)}`.execute(exec);
  let max = 0;
  for (const r of rows) {
    const n = typeof r.v === "number" ? r.v : parseInt(String(r.v), 36);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

/**
 * Avanza la secuencia de una columna para que el siguiente valor NO choque con los ids migrados (los ids viejos
 * venian de la misma secuencia: si no se avanza, el primer alta nueva repetiria uno).
 */
async function avanzarSecuencia(ctrl: ServerController<any>, campo: string, minimo: number, exec: Kysely<any> = ctrl.db.kysely): Promise<void> {
  if (minimo <= 0) return;
  const nombre = ctrl.sequenceName(campo);
  try {
    await ctrl.engine.setValue(exec, nombre, minimo);
  } catch {
    // si el motor no lo permite, se deja como estaba: el valor quemado en la base manda
  }
}

/**
 * Avanza las secuencias de la tabla al maximo ya quemado (tras una migracion): los ids viejos venian de la misma
 * secuencia, asi que el primer alta nueva repetiria uno.
 */
export async function avanzarSecuencias(ctrl: ServerController<any>, exec: Kysely<any> = ctrl.db.kysely): Promise<void> {
  for (const f of ctrl.entity.meta.persisted) {
    const def = sequenceOf(f, ctrl.entity.meta.column(f));
    if (!def) continue;
    const base = def.base ?? 10;
    // el ancho del patron (`{n:6}`): solo cuentan los valores de ese ancho (los ids opacos NO son de la secuencia)
    const ancho = /\{n:(\d+)\}/.exec(def.pattern ?? "")?.[1];
    const { rows } = await sql<{ v: unknown }>`select ${sql.id(ctrl.dbCol(f))} as ${sql.id("v")} from ${sql.table(ctrl.table)}`.execute(exec);
    let max = 0;
    for (const r of rows) {
      if (typeof r.v !== "string") continue;
      if (ancho && r.v.length !== Number(ancho)) continue;
      const n = parseInt(r.v, base);
      if (Number.isFinite(n) && n > max) max = n;
    }
    if (max > 0) await avanzarSecuencia(ctrl, f, max, exec);
  }
}
