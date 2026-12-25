/**
 * fns/migracion.ts (plugin de atención) — DEL CONTENIDO EN JSON A SUS TABLAS. Hasta ahora lo propio de cada mensaje vivía en
 * la columna `jcontenido`, sin forma declarada. Aquí cada dato pasa a su columna, se vuelve a armar lo que había a partir de
 * lo guardado y se compara mensaje por mensaje; solo si TODO coincide se retiran las columnas viejas. Lo que no tiene columna
 * se conserva en `jcrudo` y se lista. Va en una transacción: si algo no cuadra, la base queda como estaba.
 *
 * Repetirla no hace nada: la señal de que falta es la propia columna `jcontenido`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { Kysely } from "kysely";
import { sql } from "kysely";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, isoDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ESTADO_PROPUESTA, ESTADOS_MENSAJE, MOTIVOS_FALLO, TIPOS_MENSAJE, VERSION_MENSAJE, ZArchivoMensaje, ZContactoMensaje, ZOpcionMensaje, ZUbicacionMensaje } from "../contrato/index.ts";
import type { ContenidoRepartido as SplitContent, FilaMigrada as Row, MigracionMensajes } from "../schemas.ts";
import { ENTIDADES_DETALLE, ESTADOS_SALIDA } from "../schemas.ts";
import { changeRows } from "./contexto.ts";

const MESSAGES = "com_atencion_mensajes";
const DRAFTS = "com_atencion_borradores";
/** Columnas que se retiran: el contenido, y lo que ahora es de cada envío. */
const RETIRED: readonly string[] = ["jcontenido", "iexterno", "error", "motivo_fallo"];
const FILE_TYPES: readonly string[] = ["imagen", "audio", "video", "documento", "sticker"];
const CHOICE_TYPES: readonly string[] = ["botones", "opciones", "lista"];
const TRANSCRIPT_KEYS: readonly string[] = ["transcripcion", "transcripcionEstado", "transcripcionModelo", "transcripcionProveedor"];
const BATCH = 200;

const isObject = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

/** El JSON guardado: un objeto, según el motor ya leído o como texto. */
function parsed(v: unknown): Row {
  let x = v;
  for (let i = 0; i < 2 && typeof x === "string"; i++) {
    try {
      x = JSON.parse(x);
    } catch {
      return { valor: v };
    }
  }
  return x == null ? {} : isObject(x) ? { ...x } : { valor: x };
}

const without = (o: Row, keys: readonly string[]): Row => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const defined = (o: Row): Row => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
/** El mismo JSON con las llaves en orden, para comparar. */
const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** El tipo nuevo de un mensaje (los de opciones dependen de quién lo mandó). */
function kindOf(row: Row): string | null {
  const old = String(row["tipo"] ?? "texto");
  if (old === "text") return "texto";
  if (CHOICE_TYPES.includes(old)) return row["direccion"] === "entrante" ? "eleccion" : "opciones";
  return TIPOS_MENSAJE.find((t) => t === old) ?? null;
}

/** Reparte el contenido viejo de un mensaje entre sus tablas. Lo que no cumple la forma de su tabla se queda en `crudo`. */
function splitContent(row: Row): SplitContent {
  const id = String(row["id"]);
  const old = String(row["tipo"] ?? "texto");
  let crudo = parsed(row["jcontenido"]);
  const rows: Record<string, Row[]> = {};
  if (FILE_TYPES.includes(old) && crudo["iarchivo"] != null) {
    const file = defined({ iarchivo: String(crudo["iarchivo"]), clase: old, nombre: crudo["nombre"], mime: crudo["mime"], bytes: crudo["bytes"] });
    if (ZArchivoMensaje.safeParse(file).success) {
      rows["archivos"] = [{ ...file, imensaje: id, orden: 1 }];
      crudo = without(crudo, ["iarchivo", "nombre", "mime", "bytes"]);
    }
  }
  const listKey = old === "lista" ? "filas" : "botones";
  const titles = crudo[listKey];
  if (CHOICE_TYPES.includes(old) && Array.isArray(titles) && titles.length && titles.every((t) => ZOpcionMensaje.safeParse({ titulo: t }).success)) {
    const chosen = isObject(crudo["elegida"]) ? crudo["elegida"] : null;
    const at = Number(chosen?.["numero"]);
    const known = chosen !== null && at >= 1 && at <= titles.length && same(Object.keys(chosen).sort(), ["fh", "imensaje", "numero"]);
    rows["opciones"] = titles.map((titulo, i) => ({ imensaje: id, orden: i + 1, titulo, elegida: known && at === i + 1, ...(known && at === i + 1 ? { irespuesta: chosen["imensaje"], fheleccion: chosen["fh"] } : {}) }));
    crudo = without(crudo, known ? [listKey, "elegida"] : [listKey]);
  }
  if (old === "ubicacion") {
    const place = defined({ lat: crudo["lat"], lng: crudo["lng"], nombre: crudo["nombre"], direccion: crudo["direccion"] });
    if (ZUbicacionMensaje.safeParse(place).success) {
      rows["ubicaciones"] = [{ ...place, imensaje: id }];
      crudo = without(crudo, ["lat", "lng", "nombre", "direccion"]);
    }
  }
  if (old === "contacto") {
    const person = defined({ nombre: crudo["nombre"], telefono: crudo["telefono"] });
    if (ZContactoMensaje.safeParse(person).success) {
      rows["contactos"] = [{ ...person, imensaje: id, orden: 1 }];
      crudo = without(crudo, ["nombre", "telefono"]);
    }
  }
  const tipo = kindOf(row);
  if (tipo === null) crudo = { ...crudo, tipo: old };
  return { tipo: tipo ?? "texto", rows, crudo };
}

/** La transcripción que venía dentro del contenido, como fila de `textos` (null si no hay o no se entiende). */
function transcriptOf(row: Row, crudo: Row): Row | null {
  if (typeof crudo["transcripcion"] !== "string" || !row["id"]) return null;
  const fh = row["fhcre"];
  const motor = [crudo["transcripcionProveedor"], crudo["transcripcionModelo"]].filter(Boolean).join("/");
  return { id: `${row["id"]}:transcripcion`, iempresa: row["iempresa"], ichat: row["ichat"], imensaje: row["id"], clase: "transcripcion", texto: crudo["transcripcion"], motor: motor || null, estado: String(crudo["transcripcionEstado"] ?? "ok").slice(0, 20), fhcre: fh, fhact: fh };
}

/** Las claves de la transcripción, vueltas a armar desde su fila. */
function transcriptKeys(text: Row | undefined): Row {
  if (!text) return {};
  const [provider, ...model] = String(text["motor"] ?? "").split("/");
  return defined({ transcripcion: text["texto"], transcripcionEstado: text["estado"], transcripcionProveedor: provider || undefined, transcripcionModelo: model.join("/") || undefined });
}

/** El contenido viejo, vuelto a armar con lo que quedó guardado. */
function rebuild(old: Row, saved: Record<string, Row[]>, choice: Row | undefined, crudo: Row): Row {
  const file = saved["archivos"]?.[0];
  const options = saved["opciones"] ?? [];
  const chosen = options.find((o) => o["elegida"]);
  const place = saved["ubicaciones"]?.[0];
  const person = saved["contactos"]?.[0];
  return {
    ...crudo,
    ...(file ? defined({ iarchivo: file["iarchivo"], nombre: file["nombre"], mime: file["mime"], bytes: file["bytes"] }) : {}),
    ...(options.length ? { [old["tipo"] === "lista" ? "filas" : "botones"]: options.map((o) => o["titulo"]) } : {}),
    ...(chosen ? { elegida: { fh: isoDe(chosen["fheleccion"]), imensaje: chosen["irespuesta"], numero: chosen["orden"] } } : {}),
    ...(choice ? { eleccion: { imensaje: choice["imensaje"], numero: choice["orden"], titulo: choice["titulo"], via: choice["via"] } } : {}),
    ...(place ? defined({ lat: place["lat"], lng: place["lng"], nombre: place["nombre"], direccion: place["direccion"] }) : {}),
    ...(person ? { nombre: person["nombre"], telefono: person["telefono"] } : {}),
    ...transcriptKeys(saved["textos"]?.find((t) => t["clase"] === "transcripcion")),
  };
}

/** El contenido original, con lo que cambia de forma al guardarlo: el archivo por texto y las horas en ISO. */
function comparable(row: Row): Row {
  const c = parsed(row["jcontenido"]);
  const chosen = isObject(c["elegida"]) ? c["elegida"] : null;
  return { ...c, ...(c["iarchivo"] == null ? {} : { iarchivo: String(c["iarchivo"]) }), ...(chosen?.["fh"] ? { elegida: { ...chosen, fh: isoDe(chosen["fh"]) } } : {}) };
}

/** Las columnas de una tabla (vacía si la tabla no existe). */
async function columnsOf(exec: Kysely<any>, table: string): Promise<Set<string>> {
  const found = (await exec.introspection.getTables()).find((t) => t.name === table);
  return new Set(found?.columns.map((c) => c.name) ?? []);
}

/** Lee la tabla vieja de lote en lote, por id. */
async function* oldRows(tx: Kysely<any>, table: string): AsyncGenerator<Row[]> {
  let cursor = "";
  for (;;) {
    const { rows } = await sql<Row>`select * from ${sql.table(table)} where ${sql.ref("id")} > ${cursor} order by ${sql.ref("id")} limit ${sql.lit(BATCH)}`.execute(tx);
    if (rows.length) yield rows;
    if (rows.length < BATCH) return;
    cursor = String(rows.at(-1)!["id"]);
  }
}

/** Escribe un mensaje viejo en la forma nueva y anota en `before` lo que cambia en la propia fila, para comparar después. */
async function moveMessage(p: ServerPlugin, tx: Kysely<any>, row: Row, report: MigracionMensajes, before: Map<string, Row>): Promise<void> {
  before.set(String(row["id"]), { tipo: row["tipo"], estado: row["estado"] });
  const insert = (entity: string, values: Row) => ctrl(p, entity).insertOne(ctrl(p, entity).pojo(values), tx);
  const { tipo, rows, crudo } = splitContent(row);
  let rest = crudo;
  const outgoing = row["direccion"] === "saliente";
  const known = ESTADOS_MENSAJE.find((e) => e === row["estado"]);
  if (!known) rest = { ...rest, estado: row["estado"] };
  const estado = known ?? (outgoing ? "sin_confirmar" : "recibido");
  const sentAt = !outgoing || ESTADOS_SALIDA.includes(estado) ? row["fhcre"] : null;
  const intentos = outgoing ? Number(row["intentos"] ?? 1) || 1 : null;
  for (const [entity, items] of Object.entries(rows)) for (const item of items) await insert(entity, item);
  // La opción elegida se marca al pasar la pregunta; la respuesta del cliente solo aporta cómo la eligió.
  const choice = isObject(rest["eleccion"]) ? rest["eleccion"] : null;
  if (choice && await linkChoice(p, tx, String(row["id"]), choice)) rest = without(rest, ["eleccion"]);
  const transcript = transcriptOf(row, rest);
  if (transcript) {
    const texts = ctrl(p, "textos");
    const [stored] = await texts.select({ where: { id: transcript["id"] } }, tx) as unknown as Row[];
    const kept = Object.fromEntries(Object.entries(rest).filter(([k]) => TRANSCRIPT_KEYS.includes(k)));
    if (same(kept, transcriptKeys(stored ?? transcript))) {
      if (!stored) await insert("textos", transcript);
      rest = without(rest, TRANSCRIPT_KEYS);
      report.textos++;
    }
  }
  if (outgoing || row["iexterno"]) {
    const motivo = MOTIVOS_FALLO.find((m) => m === row["motivo_fallo"]) ?? null;
    await insert("entregas", { imensaje: row["id"], orden: 1, intento: intentos ?? 1, iempresa: row["iempresa"], iexterno: row["iexterno"] ?? null, estado, motivo, error: row["error"] ?? null, fhenviado: sentAt });
  }
  const claves = Object.keys(rest);
  await changeRows(ctrl(p, "mensajes"), { id: row["id"] }, { v: VERSION_MENSAJE, tipo, estado, intentos, fhintento: outgoing ? row["fhintento"] ?? row["fhcre"] : null, fhenvio: sentAt, jcrudo: claves.length ? rest : null }, tx);
  if (claves.length) report.crudos.push({ id: String(row["id"]), claves });
  report.mensajes++;
  report.archivos += rows["archivos"]?.length ?? 0;
  report.opciones += rows["opciones"]?.length ?? 0;
  report.ubicaciones += rows["ubicaciones"]?.length ?? 0;
  report.contactos += rows["contactos"]?.length ?? 0;
}

/** Une la respuesta de un cliente con la opción que eligió, si es la que quedó marcada en la pregunta. */
async function linkChoice(p: ServerPlugin, tx: Kysely<any>, answerId: string, choice: Row): Promise<boolean> {
  if (!same(Object.keys(choice).sort(), ["imensaje", "numero", "titulo", "via"])) return false;
  const options = ctrl(p, "opciones");
  const [option] = await options.select({ where: { imensaje: choice["imensaje"], irespuesta: answerId } }, tx) as unknown as Row[];
  if (!option || option["orden"] !== choice["numero"] || option["titulo"] !== choice["titulo"]) return false;
  return await changeRows(options, { imensaje: option["imensaje"], orden: option["orden"] }, { via: choice["via"] }, tx) > 0;
}

const isKnownState = (row: Row): boolean => ESTADOS_MENSAJE.some((e) => e === row["estado"]);

/** Lo que pasó de la cabecera a su envío: el identificador del canal, el fallo y el estado. */
function sameDelivery(old: Row, saved: Row | undefined, estado: unknown): boolean {
  if (estado !== old["estado"]) return false;
  if (!saved) return old["direccion"] !== "saliente" && !old["iexterno"];
  return same([saved["iexterno"] ?? null, saved["error"] ?? null, saved["motivo"] ?? null], [old["iexterno"] ?? null, old["error"] ?? null, old["motivo_fallo"] ?? null]);
}

/** Compara, mensaje por mensaje, lo que había con lo que se puede volver a armar. Lanza con los que no coinciden. */
async function assertSame(p: ServerPlugin, tx: Kysely<any>, table: string, originals: ReadonlyMap<string, Row>): Promise<void> {
  const broken: string[] = [];
  for await (const batch of oldRows(tx, table)) {
    const ids = batch.map((r) => r["id"]);
    const saved = new Map<string, Record<string, Row[]>>();
    for (const entity of ["archivos", "opciones", "ubicaciones", "contactos", "textos", "entregas"]) {
      const rows = await ctrl(p, entity).select({ where: { imensaje: { in: ids } }, }, tx) as unknown as Row[];
      for (const r of rows) {
        const own = saved.get(String(r["imensaje"])) ?? {};
        (own[entity] ??= []).push(r);
        saved.set(String(r["imensaje"]), own);
      }
    }
    const choices = new Map((await ctrl(p, "opciones").select({ where: { irespuesta: { in: ids } } }, tx) as unknown as Row[]).filter((o) => o["via"] != null).map((o) => [String(o["irespuesta"]), o]));
    const heads = new Map((await ctrl(p, "mensajes").select({ where: { id: { in: ids } } }, tx) as unknown as Row[]).map((r) => [String(r["id"]), r]));
    for (const current of batch) {
      const id = String(current["id"]);
      const row = { ...current, ...originals.get(id) };
      const head = heads.get(id);
      const own = saved.get(id) ?? {};
      own["opciones"]?.sort((a, b) => Number(a["orden"]) - Number(b["orden"]));
      const raw = parsed(head?.["jcrudo"]);
      const crudo = without(raw, [...(kindOf(row) === null ? ["tipo"] : []), ...(isKnownState(row) || table === DRAFTS ? [] : ["estado"])]);
      const before = comparable(row);
      const kept = Object.keys(crudo).some((k) => TRANSCRIPT_KEYS.includes(k)) || !("transcripcion" in before) ? { ...own, textos: [] } : own;
      if (!head || head["texto"] !== row["texto"] || !same(before, rebuild(row, kept, choices.get(id), crudo)) || (table === MESSAGES && !sameDelivery(row, own["entregas"]?.[0], isKnownState(row) ? head["estado"] : raw["estado"]))) broken.push(id);
    }
  }
  if (broken.length) throw new Error(`atencion: ${broken.length} mensajes no quedaron iguales al pasar su contenido a tablas; no se cambió nada (${broken.slice(0, 10).join(", ")})`);
}

/** Pasa los borradores del bot a mensajes con estado `propuesta`. */
async function moveDrafts(p: ServerPlugin, tx: Kysely<any>, report: MigracionMensajes): Promise<void> {
  const messages = ctrl(p, "mensajes");
  for await (const batch of oldRows(tx, DRAFTS)) {
    for (const row of batch) {
      const { tipo, rows, crudo } = splitContent({ ...row, direccion: "saliente" });
      const claves = Object.keys(crudo);
      await messages.insertOne(messages.pojo({ id: row["id"], iempresa: row["iempresa"], ichat: row["ichat"], v: VERSION_MENSAJE, direccion: "saliente", origen: "bot", tipo, texto: row["texto"], estado: ESTADO_PROPUESTA, fhcre: row["fhcre"], jcrudo: claves.length ? crudo : null }), tx);
      for (const [entity, items] of Object.entries(rows)) for (const item of items) await ctrl(p, entity).insertOne(ctrl(p, entity).pojo(item), tx);
      await ctrl(p, "propuestas").insertOne(ctrl(p, "propuestas").pojo({ imensaje: row["id"], desenlace: row["estado"] ?? "pendiente", iusuario: row["iusuario"], fhresuelto: row["fhresuelto"] }), tx);
      if (claves.length) report.crudos.push({ id: String(row["id"]), claves });
      report.propuestas++;
    }
  }
}

/** Retira las columnas viejas. En SQLite hay que soltar antes los índices que las usan. */
async function dropRetired(p: ServerPlugin, tx: Kysely<any>, present: Set<string>): Promise<void> {
  const gone = RETIRED.filter((c) => present.has(c));
  if (ctrl(p, "mensajes").engine.name === "sqlite") {
    const { rows } = await sql<{ name: string; sql: string }>`select name, sql from ${sql.table("sqlite_master")} where type = 'index' and tbl_name = ${MESSAGES} and sql is not null`.execute(tx);
    for (const ix of rows) if (gone.some((c) => new RegExp(`\\b${c}\\b`).test(ix.sql.slice(ix.sql.indexOf("("))))) await sql`drop index ${sql.id(ix.name)}`.execute(tx);
  }
  for (const c of gone) await tx.schema.alterTable(MESSAGES).dropColumn(c).execute();
}

/** Pasa el contenido viejo a sus tablas. `null` = no había nada que pasar. */
export async function migrateMessages(p: ServerPlugin): Promise<MigracionMensajes | null> {
  const db = ctrl(p, "mensajes").db.kysely;
  const present = await columnsOf(db, MESSAGES);
  const hasDrafts = (await columnsOf(db, DRAFTS)).size > 0;
  if (!present.has("jcontenido") && !hasDrafts) return null;
  const report: MigracionMensajes = { mensajes: 0, propuestas: 0, archivos: 0, opciones: 0, ubicaciones: 0, contactos: 0, textos: 0, crudos: [] };
  await db.transaction().execute(async (tx) => {
    if (present.has("jcontenido")) {
      const originals = new Map<string, Row>();
      // Primero lo que sale: la respuesta de un cliente se une a la opción de una pregunta que ya pasó.
      for (const direction of ["saliente", "entrante"]) {
        for await (const batch of oldRows(tx, MESSAGES)) for (const row of batch) if (row["direccion"] === direction) await moveMessage(p, tx, row, report, originals);
      }
      await assertSame(p, tx, MESSAGES, originals);
    }
    if (hasDrafts) {
      await moveDrafts(p, tx, report);
      await assertSame(p, tx, DRAFTS, new Map());
      await tx.schema.dropTable(DRAFTS).execute();
    }
    if (present.has("jcontenido")) await dropRetired(p, tx, present);
  });
  console.info(`[atencion] contenido en tablas: ${report.mensajes} mensajes, ${report.propuestas} propuestas, ${report.archivos} archivos, ${report.opciones} opciones; ${report.crudos.length} conservan algo en jcrudo`);
  for (const c of report.crudos) console.info(`[atencion] jcrudo ${c.id}: ${c.claves.join(", ")}`);
  return report;
}

/**
 * Borrado en cascada en la propia base: quien borre un mensaje, por donde lo borre, se lleva lo que cuelga de él. En los
 * motores sin este disparador lo hacen `delete` (la propagación del controller) y la limpieza.
 */
export async function ensureCascade(p: ServerPlugin): Promise<void> {
  const messages = ctrl(p, "mensajes");
  const engine = messages.engine.name;
  const db = messages.db.kysely;
  const deletes = sql.join(ENTIDADES_DETALLE.map((d) => sql`delete from ${sql.table(ctrl(p, d).table)} where ${sql.ref("imensaje")} = ${sql.ref("old.id")};`), sql` `);
  const name = "tr_com_atencion_mensajes_borrado";
  if (engine === "sqlite") await sql`create trigger if not exists ${sql.id(name)} after delete on ${sql.table(MESSAGES)} begin ${deletes} end`.execute(db);
  if (engine === "pg") {
    await sql`create or replace function ${sql.id(name)}() returns trigger language plpgsql as $cascada$ begin ${deletes} return old; end $cascada$`.execute(db);
    await sql`create or replace trigger ${sql.id(name)} after delete on ${sql.table(MESSAGES)} for each row execute function ${sql.id(name)}()`.execute(db);
  }
}
