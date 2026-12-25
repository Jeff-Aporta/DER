/**
 * El MENSAJE en sus tablas: lo que entra sale idéntico, se borra entero, se ordena por la hora del canal, las propuestas no
 * son parte de la conversación y un mensaje de varias partes tiene el estado de la que menos avanzó. En SQLite y PGlite.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { sql } from "kysely";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import type { Contenido, EvidenciaEnvio, MensajeAtencion, ResultadoEntrega } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { contenidoDe, crearAtencion, ENTIDADES_DETALLE, ErrorEntrega, ZMensaje } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const MOTORES = [["sqlite", () => sqliteDatabase()], ["pglite", () => pgliteDatabase()]] as const;
const MIN = 60_000;
const DIA = 24 * 60 * MIN;
const COMPLETO: Contenido = {
  texto: "¿Cuál prefieres?",
  archivos: [{ iarchivo: "a1", clase: "imagen", pie: "La carta", mime: "image/png", bytes: 1000 }],
  opciones: [{ titulo: "Pizza" }, { titulo: "Pasta", descripcion: "Con salsa" }, { titulo: "Otra", seccion: "Más" }],
  cobro: { ipedido: "p1", valor: 25000.5, moneda: "COP", asume: "cliente" },
};

async function montar(fabrica: () => ReturnType<typeof sqliteDatabase>, modo: "auto" | "entrenamiento" = "entrenamiento") {
  const db = fabrica();
  const doble = { entregar: ((m) => ({ iexterno: `ok-${m.id}` })) as (m: MensajeAtencion) => ResultadoEntrega | ResultadoEntrega[], evidencia: { que: "no_salio" } as EvidenciaEnvio, partes: [] as number[][] };
  const at = crearAtencion({
    db,
    cfg: { canales: [{ iempresa: "acme", canal: "whatsapp", icuenta: "wa-1", nombre: "Acme", modo }] },
    services: {
      entregar: (_c: unknown, _cl: unknown, m: MensajeAtencion) => {
        doble.partes.push(m.entregas.filter((e) => e.estado === "pendiente").map((e) => e.orden));
        return doble.entregar(m);
      },
      evidencia: () => doble.evidencia,
    },
  });
  await at.seed();
  const t0 = Date.now();
  const iso = (delta: number) => new Date(t0 + delta).toISOString();
  const llega = (iexterno: string, mensaje: Record<string, unknown>) => at.registrarEntrante({ canal: "whatsapp", icuenta: "wa-1", cliente: { iexterno: "57300" }, mensaje: { iexterno, ...mensaje } } as never);
  const chat = (await llega("w1", { texto: "Hola", fh: iso(0) })).chat!;
  const enviar = (c: Contenido) => at.enviar("acme", { ichat: chat.id, ...c, iusuario: "ana" });
  const uno = async (id: string) => (await at.mensajes("acme", chat.id)).find((m) => m.id === id);
  const filas = async (tabla: string) => Number((await sql<{ n: number }>`select count(*) as ${sql.id("n")} from ${sql.table(tabla)}`.execute(db.kysely)).rows[0]!.n);
  /** Cuántas filas de detalle hay en total. */
  const detalle = async () => (await Promise.all(ENTIDADES_DETALLE.map((e) => filas(at.controllers[e]!.table)))).reduce((a, b) => a + b, 0);
  return { db, at, doble, t0, iso, chat, llega, enviar, uno, detalle };
}

for (const [motor, fabrica] of MOTORES) {
  const prueba = (nombre: string, fn: (x: Awaited<ReturnType<typeof montar>>) => Promise<void>, modo?: "auto") =>
    Deno.test(`atencion mensaje (${motor}): ${nombre}`, async () => {
      const x = await montar(fabrica, modo);
      try {
        await fn(x);
      } finally {
        await x.db.destroy();
      }
    });

  prueba("uno con imagen, 3 opciones y cobro sale idéntico a como entró, y cumple el contrato", async ({ enviar, uno, chat, llega }) => {
    const cita = (await llega("w2", { texto: "¿Qué hay?" })).mensaje!;
    const pedido = { ...COMPLETO, ireply: cita.id };
    const m = await enviar(pedido);
    const leido = (await uno(m.id))!;
    assertEquals(contenidoDe(leido), pedido);
    assertEquals(leido, m);
    assertEquals([leido.v, leido.tipo, leido.ichat, leido.cobro?.estado], [1, "cobro", chat.id, "pendiente"]);
    assertEquals(leido.opciones.map((o) => [o.orden, o.titulo]), [[1, "Pizza"], [2, "Pasta"], [3, "Otra"]]);
    assertEquals(ZMensaje.parse(JSON.parse(JSON.stringify(leido))), leido);
    const lugar = await enviar({ ubicacion: { lat: 4.5, lng: -75.6, nombre: "Local" }, contactos: [{ nombre: "Ana", telefono: "300" }, { nombre: "Beto", telefono: "301" }] });
    assertEquals([lugar.ubicacion?.nombre, lugar.contactos.map((c) => c.nombre)], ["Local", ["Ana", "Beto"]]);
    const gesto = await enviar({ reaccion: { idestino: m.id, emoji: "👍" } });
    assertEquals([gesto.tipo, gesto.reaccion], ["reaccion", { idestino: m.id, emoji: "👍" }]);
  });

  prueba("lo que no cabe en el contrato no se guarda", async ({ at, chat, enviar, detalle, llega }) => {
    const antes = await detalle();
    await assertRejects(() => at.enviar("acme", { ichat: chat.id, texto: "x", iusuario: "ana", contenido: { url: "https://x" } } as never), Error);
    await assertRejects(() => enviar({ texto: "x", opciones: [{ titulo: "t".repeat(25) }] }), Error, "opciones[0].titulo");
    await assertRejects(() => llega("w-vacio", {}), Error, "sin contenido");
    assertEquals([await detalle(), (await at.mensajes("acme", chat.id)).length], [antes, 1]);
  });

  prueba("lo que manda el canal y no se entiende se guarda crudo y no sale en el mensaje", async ({ at, llega }) => {
    const m = (await llega("w-raro", { tipo: "imagen", crudo: { media_id: "123" } })).mensaje!;
    assertEquals([m.tipo, "jcrudo" in m], ["imagen", false]);
    const fila = await at.controllers["mensajes"]!.get({ id: m.id }) as unknown as { jcrudo: unknown };
    assertEquals(fila.jcrudo, { media_id: "123" });
  });

  prueba("al borrar un mensaje se va todo lo que cuelga de él, lo borre quien lo borre", async ({ db, at, enviar, detalle }) => {
    const antes = await detalle();
    const uno = await enviar(COMPLETO);
    const dos = await enviar(COMPLETO);
    assertEquals(await detalle(), antes + 12, "cada uno: 1 archivo, 3 opciones, 1 cobro y 1 envío");
    await at.controllers["mensajes"]!.delete({ id: uno.id });
    assertEquals(await detalle(), antes + 6);
    await sql`delete from ${sql.table("com_atencion_mensajes")} where ${sql.ref("id")} = ${dos.id}`.execute(db.kysely);
    assertEquals(await detalle(), antes);
  });

  prueba("la limpieza de un fallido vencido también se lleva sus detalles", async ({ at, doble, t0, enviar, detalle }) => {
    const antes = await detalle();
    doble.entregar = () => { throw new Error("no"); };
    await enviar(COMPLETO);
    assertEquals((await at.depurarFallidos({ ahoraMs: t0 + DIA })).borrados.length, 1);
    assertEquals(await detalle(), antes);
  });

  prueba("se ordena por la hora del canal y, a igualdad, por id; paginar no repite ni salta", async ({ at, iso, chat, llega, enviar }) => {
    await llega("w3", { texto: "tercero", fh: iso(3 * MIN) });
    await llega("w2", { texto: "segundo, llegó tarde", fh: iso(2 * MIN) });
    for (const n of [1, 2, 3]) await llega(`w-igual-${n}`, { texto: `igual ${n}`, fh: iso(4 * MIN) });
    const mio = await enviar({ texto: "lo mandé antes" });
    await at.fijarHora(mio.id, iso(MIN));
    const todos = await at.mensajes("acme", chat.id);
    assertEquals(todos.slice(0, 4).map((m) => m.texto), ["Hola", "lo mandé antes", "segundo, llegó tarde", "tercero"]);
    const iguales = todos.slice(4).map((m) => m.id);
    assertEquals(iguales, [...iguales].sort());
    const paginas: string[] = [];
    let pagina = await at.mensajes("acme", chat.id, 2);
    while (pagina.length) {
      paginas.unshift(...pagina.map((m) => m.id));
      pagina = await at.mensajes("acme", chat.id, 2, paginas[0]);
    }
    assertEquals(paginas, todos.map((m) => m.id));
    assertEquals(new Date((await at.chats("acme"))[0]!.fhultimo).toISOString(), iso(4 * MIN), "la bandeja usa la misma hora");
  });

  prueba("un entrante que llega tarde no atrasa su chat en la bandeja", async ({ at, iso, llega }) => {
    await llega("w5", { texto: "nuevo", fh: iso(5 * MIN) });
    await llega("w-viejo", { texto: "viejo", fh: iso(-60 * MIN) });
    assertEquals(new Date((await at.chats("acme"))[0]!.fhultimo).toISOString(), iso(5 * MIN));
  });

  prueba("una propuesta no es parte de la conversación, ni de su calificación, ni de la bandeja, ni de la limpieza", async ({ at, t0, iso, chat }) => {
    const { propuesta } = await at.proponer("acme", { ichat: chat.id, ...COMPLETO, motivo: "pidió la carta", modelo: "doble", ms: 900, fuentes: [{ dato: "Pizza 25.000", origen: "productos", iorigen: "7" }] });
    assertEquals([propuesta!.estado, propuesta!.propuesta?.motivo, propuesta!.propuesta?.ms, propuesta!.fuentes[0]?.iorigen, propuesta!.entregas], ["propuesta", "pidió la carta", 900, "7", []]);
    assertEquals(contenidoDe(propuesta!), COMPLETO, "tiene la forma de lo que se enviaría");
    assertEquals((await at.mensajes("acme", chat.id)).map((m) => m.texto), ["Hola"]);
    assertEquals((await at.propuestas("acme")).map((m) => m.id), [propuesta!.id]);
    assertEquals((await at.vistaCalificacion(chat.id, chat.codigo)).mensajes, []);
    await assertRejects(() => at.calificar({ ichat: chat.id, codigo: chat.codigo, imensaje: propuesta!.id, valor: 5 }), Error, "no se puede calificar");
    assertEquals((await at.depurarFallidos({ ahoraMs: t0 + 30 * DIA })).revisados, 0);
    assertEquals((await at.marcarInterrumpidos({ ahoraMs: t0 + 30 * DIA })).revisados, 0);
    // Recolocar el chat tampoco la mira.
    const { mensaje } = await at.registrarSaliente({ canal: "whatsapp", icuenta: "wa-1", cliente: { iexterno: "57300" }, mensaje: { iexterno: "s1", texto: "ya", fh: iso(-5 * MIN) } });
    await at.fijarHora(mensaje!.id, iso(-10 * MIN));
    assertEquals(new Date((await at.chats("acme"))[0]!.fhultimo).toISOString(), iso(0));
  });

  prueba("aprobar una propuesta envía lo mismo que se propuso, una sola vez, y deja quién la usó", async ({ at, doble, chat }) => {
    const { propuesta } = await at.proponer("acme", { ichat: chat.id, ...COMPLETO });
    const r = await Promise.allSettled(["ana", "caro"].map((u) => at.resolverPropuesta("acme", u, { id: propuesta!.id, accion: "enviar" })));
    const [hecho] = r.flatMap((x) => x.status === "fulfilled" ? [x.value] : []);
    assertEquals([r.filter((x) => x.status === "fulfilled").length, doble.partes.length], [1, 1]);
    assertEquals(contenidoDe(hecho!.mensaje!), COMPLETO);
    assertEquals([hecho!.propuesta.estado, hecho!.propuesta.propuesta?.desenlace, hecho!.propuesta.propuesta?.ienviado], ["propuesta", "enviado", hecho!.mensaje!.id]);
    assert(["ana", "caro"].includes(hecho!.propuesta.propuesta!.iusuario!));
    assertEquals((await at.propuestas("acme")).length, 0);
  });

  prueba("si la propuesta no se puede enviar, sigue pendiente", async ({ db, at, chat }) => {
    const { propuesta } = await at.proponer("acme", { ichat: chat.id, texto: "¿Sigues ahí?" });
    await sql`update ${sql.table("com_atencion_chats")} set ${sql.ref("fhventana")} = ${new Date(0).toISOString()}`.execute(db.kysely);
    await assertRejects(() => at.resolverPropuesta("acme", "ana", { id: propuesta!.id, accion: "enviar" }), Error, "ventana");
    assertEquals((await at.propuestas("acme")).map((m) => [m.id, m.propuesta?.iusuario]), [[propuesta!.id, null]]);
  });

  prueba("en automático se envía y conserva de dónde salió", async ({ at, chat }) => {
    const r = await at.proponer("acme", { ichat: chat.id, texto: "Vale 10", motivo: "preguntó", modelo: "doble", fuentes: [{ dato: "10", origen: "productos" }] });
    assertEquals([r.enviado, r.mensaje?.estado, r.mensaje?.propuesta?.desenlace, r.mensaje?.propuesta?.modelo, r.mensaje?.fuentes.length], [true, "enviado", "enviado", "doble", 1]);
  }, "auto");

  prueba("lo que elige el cliente queda en la opción; la última elección manda y no se cruza de chat", async ({ at, iso, llega, enviar, uno }) => {
    const m = await enviar(COMPLETO);
    const a = (await llega("e1", { texto: "Pizza", elige: { imensaje: m.id, orden: 1, via: "boton" }, fh: iso(MIN) })).mensaje!;
    assertEquals(a.tipo, "eleccion");
    const b = (await llega("e2", { texto: "Otra", elige: { imensaje: m.id, orden: 3, via: "lista" }, fh: iso(2 * MIN) })).mensaje!;
    assertEquals((await uno(m.id))!.opciones.map((o) => [o.elegida, o.irespuesta, o.via, o.fheleccion]), [[false, null, null, null], [false, null, null, null], [true, b.id, "lista", iso(2 * MIN)]]);
    const ajeno = await at.registrarEntrante({ canal: "whatsapp", icuenta: "wa-1", cliente: { iexterno: "999" }, mensaje: { iexterno: "e3", texto: "Pizza", elige: { imensaje: m.id, orden: 1 } } });
    assertEquals([ajeno.mensaje?.tipo, (await uno(m.id))!.opciones.map((o) => o.elegida)], ["texto", [false, false, true]]);
    assertEquals((await llega("e4", { texto: "?", elige: { imensaje: m.id, orden: 9 } })).mensaje?.tipo, "texto");
  });

  prueba("un mensaje de varias partes tiene el estado de la menos avanzada y cada aviso cae en la suya", async ({ at, doble, enviar, uno }) => {
    doble.entregar = () => [{ iexterno: "p1" }, { iexterno: "p2" }, { iexterno: "p3" }];
    const m = await enviar(COMPLETO);
    assertEquals([m.estado, m.entregas.map((e) => [e.orden, e.iexterno, e.estado])], ["enviado", [[1, "p1", "enviado"], [2, "p2", "enviado"], [3, "p3", "enviado"]]]);
    await at.avanzarEstado(m.id, "leido", { iexterno: "p1" });
    await at.avanzarEstado(m.id, "entregado", { iexterno: "p2" });
    assertEquals([(await uno(m.id))!.estado, (await uno(m.id))!.entregas.map((e) => e.estado)], ["enviado", ["leido", "entregado", "enviado"]]);
    await at.avanzarEstado(m.id, "entregado", { iexterno: "p3", fh: "2026-12-25T10:00:00.000Z" });
    const ya = (await uno(m.id))!;
    assertEquals([ya.estado, ya.entregas[2]?.fhentregado], ["entregado", "2026-12-25T10:00:00.000Z"]);
    assertEquals(await at.avanzarEstado(m.id, "leido", { iexterno: "de-otro" }), false);
  });

  prueba("reintentar manda solo las partes que faltan y conserva las que ya salieron", async ({ at, doble, enviar }) => {
    doble.entregar = () => [{ iexterno: "p1" }, { error: "Rechazado", motivo: "rechazado" }];
    const m = await enviar(COMPLETO);
    assertEquals([m.estado, m.entregas.map((e) => e.estado)], ["fallido", ["enviado", "fallido"]]);
    doble.entregar = () => ({ iexterno: "p2" });
    const r = await at.reintentar("acme", "ana", { id: m.id });
    assertEquals(doble.partes, [[1], [2]]);
    assertEquals([r.mensaje.estado, r.mensaje.entregas.map((e) => [e.orden, e.intento, e.iexterno, e.estado])], ["enviado", [[1, 1, "p1", "enviado"], [2, 1, null, "fallido"], [2, 2, "p2", "enviado"]]]);
  });

  prueba("una parte de la que el canal no contesta queda sin confirmar, no en camino para siempre", async ({ at, doble, enviar }) => {
    doble.entregar = () => [{ error: "a" }, { error: "b" }];
    const m = await enviar(COMPLETO);
    doble.entregar = () => ({ iexterno: "solo-la-primera" });
    const r = await at.reintentar("acme", "ana", { id: m.id });
    assertEquals([r.mensaje.estado, r.mensaje.entregas.filter((e) => e.intento === 2).map((e) => [e.estado, e.motivo])], ["sin_confirmar", [["enviado", null], ["sin_confirmar", "interrumpido"]]]);
  });

  prueba("un mismo identificador del canal no entra dos veces, aunque sea de un envío del equipo", async ({ at, doble, enviar, llega, chat }) => {
    doble.entregar = () => ({ iexterno: "wamid.x" });
    const m = await enviar({ texto: "hola" });
    const eco = await at.registrarSaliente({ canal: "whatsapp", icuenta: "wa-1", cliente: { iexterno: "57300" }, mensaje: { iexterno: "wamid.x", texto: "hola" } });
    assertEquals([eco.nuevo, eco.mensaje?.id], [false, m.id]);
    assertEquals((await llega("w1", { texto: "Hola" })).nuevo, false);
    assertEquals((await at.mensajes("acme", chat.id)).length, 2);
  });

  prueba("un proceso que se cortó antes de abrir el envío no deja el mensaje en camino", async ({ db, at, doble, t0, enviar, uno }) => {
    doble.entregar = () => { throw new ErrorEntrega("rechazado", "no"); };
    const m = await enviar({ texto: "hola" });
    await sql`update ${sql.table("com_atencion_mensajes")} set ${sql.ref("estado")} = 'pendiente', ${sql.ref("intentos")} = 2 where ${sql.ref("id")} = ${m.id}`.execute(db.kysely);
    assertEquals((await at.marcarInterrumpidos({ ahoraMs: t0 + 10 * MIN })).marcados, []);
    assertEquals((await uno(m.id))!.estado, "fallido");
  });
}
