/**
 * La MIGRACIÓN del contenido: una base con `jcontenido` pasa a sus tablas sin perder un dato, repetirla no cambia nada y, si
 * algo no cuadra, la base queda como estaba. En SQLite y PGlite.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { sql } from "kysely";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import { crearAtencion, migrateMessages, ZMensaje } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import type { MensajeAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const MOTORES = [["sqlite", () => sqliteDatabase()], ["pglite", () => pgliteDatabase()]] as const;
const FH = "2026-12-24T10:00:00.000Z";
type Viejo = { id: string; direccion?: string; tipo?: string; texto?: string | null; contenido?: unknown; estado?: string; iexterno?: string | null; error?: string | null; motivo?: string | null; intentos?: number | null };

/** Los mensajes de antes, uno por cada forma que hay en producción. */
const VIEJOS: Viejo[] = [
  { id: "m01", tipo: "text", texto: "hola", iexterno: "w1" },
  { id: "m02", direccion: "saliente", tipo: "imagen", texto: "mira", iexterno: "w2", estado: "leido", intentos: 1, contenido: { iarchivo: 7, url: "https://x/7", nombre: "a.png", mime: "image/png", bytes: 90, variantes: { chat: { url: "https://x/c", ancho: 1 } } } },
  { id: "m03", direccion: "saliente", tipo: "botones", texto: "¿sí?", iexterno: "w3", estado: "entregado", intentos: 1, contenido: { botones: ["Sí", "No"], elegida: { fh: FH, imensaje: "m04", numero: 2 } } },
  { id: "m04", tipo: "botones", texto: "No", iexterno: "w4", contenido: { eleccion: { imensaje: "m03", numero: 2, titulo: "No", via: "boton" } } },
  { id: "m05", tipo: "botones", texto: "Sí", iexterno: "w5", contenido: { eleccion: { imensaje: "m03", numero: 1, titulo: "Sí", via: "boton" }, reacciones: { equipo: { emoji: "👍", fh: FH, iusuario: "ana" } } } },
  { id: "m06", direccion: "saliente", tipo: "lista", texto: "elige", iexterno: "w6", estado: "enviado", contenido: { boton: "Ver", filas: ["Uno", "Dos", "Tres"] } },
  { id: "m07", direccion: "saliente", tipo: "audio", iexterno: "w7", estado: "enviado", contenido: { iarchivo: 8, url: "https://x/8", nombre: "n.ogg", mime: "audio/ogg", bytes: 5, transcripcion: "hola", transcripcionEstado: "ok", transcripcionModelo: "org/whisper", transcripcionProveedor: "local" } },
  { id: "m08", direccion: "saliente", tipo: "ubicacion", iexterno: "w8", estado: "enviado", contenido: { lat: 4.5, lng: -75.6, nombre: "Local" } },
  { id: "m09", direccion: "saliente", tipo: "contacto", iexterno: "w9", estado: "enviado", contenido: { nombre: "Ana", telefono: "300" } },
  { id: "m10", direccion: "saliente", tipo: "sticker", iexterno: "w10", estado: "enviado", contenido: { nombre: "s.webp", mime: "image/webp", tamano: 9, datos: "UklGRg==" } },
  { id: "m11", direccion: "saliente", tipo: "texto", texto: "no salió", estado: "fallido", error: "131047", motivo: "ventana_cerrada", intentos: 2 },
  { id: "m12", direccion: "saliente", tipo: "plantilla", texto: "recordatorio", iexterno: "w12", estado: "enviado", contenido: { nombre: "recordatorio" } },
  { id: "m13", tipo: "imagen", iexterno: "w13" },
];

/** Vuelve la base a como era antes: las columnas viejas, los borradores y ninguna tabla de detalle. */
async function envejecer(db: ReturnType<typeof sqliteDatabase>, viejos: Viejo[]) {
  const k = db.kysely;
  const pg = await sql`select sqlite_version()`.execute(k).then(() => false, () => true);
  /** Los tipos con que DER creó estas columnas en cada motor. */
  const tipo = (c: string) => c === "id" ? "varchar(40) primary key" : c === "intentos" ? "integer" : pg && c.startsWith("fh") ? "timestamptz" : pg && c === "jcontenido" ? "jsonb" : "text";
  const cols = ["id", "iempresa", "ichat", "direccion", "origen", "iusuario", "tipo", "texto", "jcontenido", "ireply", "iexterno", "estado", "error", "motivo_fallo", "intentos", "fhintento", "fhcre"];
  const crear = (tabla: string, columnas: string[]) => sql`create table ${sql.table(tabla)} (${sql.join(columnas.map((c) => sql`${sql.id(c)} ${sql.raw(tipo(c))}`))})`.execute(k);
  await crear("com_atencion_mensajes", cols);
  await crear("com_atencion_borradores", ["id", "iempresa", "ichat", "tipo", "texto", "jcontenido", "estado", "iusuario", "fhcre", "fhresuelto"]);
  await sql`create index ${sql.id("ix_com_atencion_mensajes_externo")} on ${sql.table("com_atencion_mensajes")} (iempresa, iexterno)`.execute(k);
  for (const v of viejos) {
    const direccion = v.direccion ?? "entrante";
    await sql`insert into ${sql.table("com_atencion_mensajes")} (id, iempresa, ichat, direccion, origen, tipo, texto, jcontenido, iexterno, estado, error, motivo_fallo, intentos, fhcre)
      values (${v.id}, 'acme', 'c1', ${direccion}, ${direccion === "saliente" ? "bot" : "cliente"}, ${v.tipo ?? "texto"}, ${v.texto ?? null}, ${v.contenido === undefined ? null : JSON.stringify(v.contenido)}, ${v.iexterno ?? null}, ${v.estado ?? "recibido"}, ${v.error ?? null}, ${v.motivo ?? null}, ${v.intentos ?? null}, ${FH})`.execute(k);
  }
}

for (const [motor, fabrica] of MOTORES) {
  const prueba = (nombre: string, fn: (db: ReturnType<typeof sqliteDatabase>) => Promise<void>) =>
    Deno.test(`atencion migración (${motor}): ${nombre}`, async () => {
      const db = fabrica();
      const info = console.info;
      console.info = () => {};
      try {
        await fn(db);
      } finally {
        console.info = info;
        await db.destroy();
      }
    });
  const leer = async (at: ReturnType<typeof crearAtencion>): Promise<Record<string, MensajeAtencion>> => {
    const chats = at.controllers["chats"]!;
    if (!await chats.get({ id: "c1" })) await chats.post(chats.pojo({ id: "c1", iempresa: "acme", icanal: "k", icliente: "u", codigo: "1234", fhultimo: FH, fhcre: FH }));
    return Object.fromEntries((await at.mensajes("acme", "c1", 200)).map((m) => [m.id, m]));
  };
  const crudoDe = async (at: ReturnType<typeof crearAtencion>, id: string) => (await at.controllers["mensajes"]!.get({ id }) as unknown as { jcrudo: Record<string, unknown> | null }).jcrudo;
  const columnas = async (db: ReturnType<typeof sqliteDatabase>, tabla: string) => (await db.kysely.introspection.getTables()).find((t) => t.name === tabla)?.columns.map((c) => c.name) ?? null;

  prueba("cada forma de contenido queda en su tabla y todo mensaje cumple el contrato", async (db) => {
    await envejecer(db, VIEJOS);
    const at = crearAtencion({ db, cfg: {}, services: {} });
    await at.seed();
    const m = await leer(at);
    assertEquals(Object.keys(m).sort(), VIEJOS.map((v) => v.id), "ni uno menos");
    for (const x of Object.values(m)) ZMensaje.parse(x);
    for (const v of VIEJOS) assertEquals([m[v.id]!.texto, m[v.id]!.fhcre], [v.texto ?? null, FH]);
    assertEquals(m["m01"]!.tipo, "texto", "«text» y «texto» eran lo mismo");
    assertEquals(m["m02"]!.archivos, [{ orden: 1, iarchivo: "7", clase: "imagen", pie: null, segundos: null, nombre: "a.png", mime: "image/png", bytes: 90 }]);
    assertEquals(m["m03"]!.opciones.map((o) => [o.titulo, o.elegida, o.irespuesta, o.via, o.fheleccion]), [["Sí", false, null, null, null], ["No", true, "m04", "boton", FH]]);
    assertEquals([m["m03"]!.tipo, m["m04"]!.tipo, m["m06"]!.tipo], ["opciones", "eleccion", "opciones"]);
    assertEquals(m["m06"]!.opciones.map((o) => o.titulo), ["Uno", "Dos", "Tres"]);
    assertEquals(m["m07"]!.textos.map((t) => [t.clase, t.texto, t.motor, t.estado]), [["transcripcion", "hola", "local/org/whisper", "ok"]]);
    assertEquals([m["m08"]!.ubicacion?.lat, m["m09"]!.contactos[0]?.telefono], [4.5, "300"]);
    assertEquals([m["m02"]!.entregas[0]?.iexterno, m["m02"]!.estado, m["m02"]!.fhenvio], ["w2", "leido", FH]);
    assertEquals([m["m11"]!.entregas[0]?.motivo, m["m11"]!.entregas[0]?.error, m["m11"]!.entregas[0]?.intento, m["m11"]!.fhenvio], ["ventana_cerrada", "131047", 2, null]);
    assertEquals(m["m06"]!.intentos, 1, "un saliente sin la cuenta de intentos tuvo uno");
    assertEquals((await at.registrarEntrante({ canal: "whatsapp", icuenta: "x", cliente: { iexterno: "1" }, mensaje: { iexterno: "w1", texto: "x" } })).canal, null);
  });

  prueba("lo que no tiene columna se conserva en `jcrudo` y se lista; lo demás no deja nada ahí", async (db) => {
    await envejecer(db, VIEJOS);
    const at = crearAtencion({ db, cfg: {}, services: {} });
    for (const c of at.list) {
      await c.seed();
      await c.syncSchema();
    }
    const r = (await migrateMessages(at))!;
    assertEquals([r.mensajes, r.archivos, r.opciones, r.textos], [13, 2, 5, 1]);
    assertEquals(Object.fromEntries(r.crudos.map((c) => [c.id, c.claves.sort()])), { m02: ["url", "variantes"], m05: ["eleccion", "reacciones"], m06: ["boton"], m07: ["url"], m10: ["datos", "mime", "nombre", "tamano"], m12: ["nombre", "tipo"] });
    assertEquals(await crudoDe(at, "m10"), VIEJOS[9]!.contenido);
    assertEquals(await crudoDe(at, "m03"), null);
  });

  prueba("repetirla no cambia nada y las columnas viejas ya no están", async (db) => {
    await envejecer(db, VIEJOS);
    const at = crearAtencion({ db, cfg: {}, services: {} });
    await at.seed();
    const antes = await leer(at);
    for (const c of ["jcontenido", "iexterno", "error", "motivo_fallo"]) assert(!(await columnas(db, "com_atencion_mensajes"))!.includes(c), c);
    assertEquals(await columnas(db, "com_atencion_borradores"), null);
    const otra = crearAtencion({ db, cfg: {}, services: {} });
    await otra.seed();
    assertEquals(await migrateMessages(otra), null);
    assertEquals(await leer(otra), antes);
  });

  prueba("los borradores pasan a propuestas con su desenlace", async (db) => {
    await envejecer(db, []);
    for (const [id, estado] of [["b1", "pendiente"], ["b2", "corregido"]] as const) await sql`insert into ${sql.table("com_atencion_borradores")} (id, iempresa, ichat, tipo, texto, jcontenido, estado, iusuario, fhcre) values (${id}, 'acme', 'c1', 'botones', '¿sí?', ${JSON.stringify({ botones: ["Sí"] })}, ${estado}, ${estado === "pendiente" ? null : "ana"}, ${FH})`.execute(db.kysely);
    const at = crearAtencion({ db, cfg: {}, services: {} });
    await at.seed();
    const [p, ...mas] = await at.propuestas("acme");
    assertEquals([p?.id, p?.estado, p?.opciones[0]?.titulo, mas.length], ["b1", "propuesta", "Sí", 0]);
    const b2 = await at.controllers["propuestas"]!.get({ imensaje: "b2" }) as unknown as { desenlace: string; iusuario: string };
    assertEquals([b2.desenlace, b2.iusuario], ["corregido", "ana"]);
    assertEquals(Object.keys(await leer(at)), []);
  });

  prueba("si algo no cuadra no se retira nada: la base queda como estaba", async (db) => {
    await envejecer(db, VIEJOS);
    const at = crearAtencion({ db, cfg: {}, services: {} });
    for (const c of at.list) {
      await c.seed();
      await c.syncSchema();
    }
    // Una base que se come un dato al guardarlo.
    const opciones = at.controllers["opciones"]!;
    const original = opciones.insertOne.bind(opciones);
    opciones.insertOne = (o, exec) => original(Object.assign(o as object, (o as unknown as { titulo: string }).titulo === "Dos" ? { titulo: "Do" } : {}) as typeof o, exec);
    await assertRejects(() => migrateMessages(at), Error, "m06");
    assert((await columnas(db, "com_atencion_mensajes"))!.includes("jcontenido"));
    const { rows } = await sql<{ n: number }>`select count(*) as ${sql.id("n")} from ${sql.table("com_atencion_mensaje_archivos")}`.execute(db.kysely);
    assertEquals(Number(rows[0]!.n), 0);
    opciones.insertOne = original;
    // Y una que pierde por qué no salió un mensaje.
    const entregas = at.controllers["entregas"]!;
    const guardar = entregas.insertOne.bind(entregas);
    entregas.insertOne = (o, exec) => guardar(Object.assign(o as object, { error: null }) as typeof o, exec);
    await assertRejects(() => migrateMessages(at), Error, "m11");
    entregas.insertOne = guardar;
    // Y una que cambia en qué estado iba.
    const mensajes = at.controllers["mensajes"]!;
    const escribir = mensajes.toDb.bind(mensajes);
    mensajes.toDb = (k, v) => escribir(k, k === "estado" && v === "leido" ? "enviado" : v);
    await assertRejects(() => migrateMessages(at), Error, "m02");
    mensajes.toDb = escribir;
    assertEquals((await migrateMessages(at))!.mensajes, 13, "arreglada la causa, pasa entera");
  });
}
