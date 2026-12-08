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
import { sql, type Kysely } from "kysely";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { sequenceOf } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import type { EstadoMigracion, MigracionDatos, RenombreTabla } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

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


/**
 * Avanza la secuencia de una columna para que el siguiente valor NO choque con los ids migrados (los ids viejos
 * venian de la misma secuencia: si no se avanza, el primer alta nueva repetiria uno).
 */
async function avanzarSecuencia(ctrl: ServerController<any>, campo: string, minimo: number, exec: Kysely<any> = ctrl.db.kysely): Promise<void> {
  if (minimo <= 0) return;
  const nombre = ctrl.sequenceName(campo);
  const motor = ctrl.engine.name;
  try {
    if (motor === "pg" || motor === "pglite") await sql`select setval(${nombre}, ${minimo})`.execute(exec);
    else if (motor === "mssql") await sql.raw(`alter sequence ${nombre} restart with ${minimo}`).execute(exec);
    else await sql`update _sequences set value = ${minimo} where name = ${nombre}`.execute(exec);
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
