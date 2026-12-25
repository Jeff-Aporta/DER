/**
 * Los mensajes que no salieron: qué estado les queda, cómo se reintentan sin duplicarse y cuándo se borran. Corre en DOS
 * motores (SQLite y PGlite) con el reloj inyectado y el canal real cambiado por un doble.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { sql } from "kysely";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import type { DepuradosAtencion, EvidenciaEnvio, MensajeAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { crearAtencion, ErrorEntrega, falloDeEntregas, retryBlock } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const MOTORES = [["sqlite", () => sqliteDatabase()], ["pglite", () => pgliteDatabase()]] as const;
const MIN = 60_000;
const DIA = 24 * 60 * MIN;
const TABLA = "com_atencion_mensajes";
const ENTREGAS = "com_atencion_mensaje_entregas";

type Entrega = (m: MensajeAtencion) => Promise<{ iexterno: string }> | { iexterno: string };

/** Por qué no salió un mensaje, según su último envío. */
const motivo = (m: MensajeAtencion | undefined) => (m && falloDeEntregas(m.entregas)?.motivo) ?? null;
const error = (m: MensajeAtencion | undefined) => (m && falloDeEntregas(m.entregas)?.error) ?? null;
/** El identificador que el canal le dio a su último envío. */
const externo = (m: MensajeAtencion | undefined) => m?.entregas.at(-1)?.iexterno ?? null;

/** Un plugin con un chat abierto ahora mismo; `estado` guarda los dobles que cada prueba cambia. */
async function montar(fabrica: () => ReturnType<typeof sqliteDatabase>) {
  const db = fabrica();
  const doble = {
    entregar: ((m) => ({ iexterno: `ok-${m.id}` })) as Entrega,
    evidencia: (() => ({ que: "no_salio" })) as (m: MensajeAtencion) => EvidenciaEnvio | Promise<EvidenciaEnvio>,
    entregas: 0,
    avisos: [] as DepuradosAtencion[],
    vistos: [] as string[],
  };
  const at = crearAtencion({
    db,
    cfg: { canales: [{ iempresa: "acme", canal: "whatsapp", icuenta: "wa-1", nombre: "Acme" }] },
    services: {
      entregar: (_c: unknown, _cl: unknown, m: MensajeAtencion) => {
        doble.entregas++;
        return doble.entregar(m);
      },
      evidencia: (m: MensajeAtencion) => doble.evidencia(m),
      alDepurar: (r: DepuradosAtencion) => void doble.avisos.push(r),
      alMensaje: (m: MensajeAtencion) => void doble.vistos.push(m.estado),
    },
  });
  await at.seed();
  const t0 = Date.now();
  const escribe = (id: string, fh = t0) => at.registrarEntrante({ canal: "whatsapp", icuenta: "wa-1", cliente: { iexterno: "57300" }, mensaje: { iexterno: id, texto: "Hola", fh: new Date(fh).toISOString() } });
  const chat = (await escribe("w1")).chat!;
  const enviar = (texto = "Te ayudo") => at.enviar("acme", { ichat: chat.id, texto, iusuario: "ana" });
  /** Un mensaje que el canal rechazó. */
  const fallido = async (texto?: string) => {
    const antes = doble.entregar;
    doble.entregar = () => { throw new Error("Rechazado por el canal"); };
    const m = await enviar(texto);
    doble.entregar = antes;
    return m;
  };
  const uno = async (id: string) => (await at.mensajes("acme", chat.id)).find((m) => m.id === id);
  return { db, at, doble, t0, chat, escribe, enviar, fallido, uno };
}

for (const [motor, fabrica] of MOTORES) {
  const prueba = (nombre: string, fn: (x: Awaited<ReturnType<typeof montar>>) => Promise<void>) =>
    Deno.test(`atencion fallidos (${motor}): ${nombre}`, async () => {
      const x = await montar(fabrica);
      try {
        await fn(x);
      } finally {
        await x.db.destroy();
      }
    });

  prueba("un rechazo es `fallido`; una conexión cortada es `sin_confirmar`; el canal puede decir el motivo", async ({ doble, enviar, fallido }) => {
    const m = await fallido();
    assertEquals([m.estado, motivo(m), error(m), m.intentos], ["fallido", "rechazado", "Rechazado por el canal", 1]);
    assert(m.fhintento);
    doble.entregar = () => { throw new DOMException("tardó demasiado", "TimeoutError"); };
    assertEquals([(await enviar()).estado, motivo(await enviar())], ["sin_confirmar", "conexion"]);
    doble.entregar = () => { throw new TypeError("error sending request for url (https://canal)"); };
    assertEquals((await enviar()).estado, "sin_confirmar");
    doble.entregar = () => { throw new ErrorEntrega("destinatario_invalido", "Ese número no existe"); };
    const invalido = await enviar();
    assertEquals([invalido.estado, motivo(invalido)], ["fallido", "destinatario_invalido"]);
  });

  prueba("reintentar reusa el mismo mensaje, suma el intento y avisa mientras va en camino", async ({ at, doble, chat, fallido, uno }) => {
    const m = await fallido();
    const cuantos = (await at.mensajes("acme", chat.id)).length;
    doble.vistos.length = 0;
    const r = await at.reintentar("acme", "caro", { id: m.id });
    assertEquals([r.reintentado, r.mensaje.id, r.mensaje.estado, r.mensaje.intentos, r.mensaje.iusuario], [true, m.id, "enviado", 2, "caro"]);
    assertEquals([externo(r.mensaje), error(r.mensaje), motivo(r.mensaje)], [`ok-${m.id}`, null, null]);
    assertEquals((await at.mensajes("acme", chat.id)).length, cuantos, "no aparece otra burbuja");
    assertEquals(doble.vistos, ["pendiente", "enviado"]);
    assertEquals((await at.reintentar("acme", "caro", { id: m.id })).reintentado, false, "un enviado no se reintenta");
    assertEquals((await uno(m.id))?.intentos, 2);
    await assertRejects(() => at.reintentar("zeta", "caro", { id: m.id }), Error, "No existe");
  });

  prueba("dos reintentos a la vez producen una sola entrega", async ({ at, doble, fallido }) => {
    const m = await fallido();
    doble.entregas = 0;
    const r = await Promise.all([at.reintentar("acme", "ana", { id: m.id }), at.reintentar("acme", "caro", { id: m.id })]);
    assertEquals(doble.entregas, 1);
    assertEquals(r.filter((x) => x.reintentado).length, 1);
  });

  prueba("lo que no puede salir dice por qué y no se envía", async ({ at, doble, t0, enviar, fallido }) => {
    const m = await fallido();
    doble.entregas = 0;
    await assertRejects(() => at.reintentar("acme", "ana", { id: m.id }, t0 + DIA), Error, "ventana");
    doble.entregar = () => { throw new ErrorEntrega("destinatario_invalido", "Ese número no existe"); };
    const invalido = await enviar();
    doble.entregas = 0;
    await assertRejects(() => at.reintentar("acme", "ana", { id: invalido.id }), Error, "no es válida");
    assertEquals(doble.entregas, 0);
    const abierta = { ichat: "c", fhcliente: null, fhvence: null, vencida: false };
    assertEquals(retryBlock(m, "whatsapp", abierta), null);
    assert(retryBlock(m, "whatsapp", { ...abierta, vencida: true }));
    assertEquals(retryBlock(m, "telegram", { ...abierta, vencida: true }), null, "Telegram no tiene ventana");
  });

  prueba("a las 23 h 59 min sigue; a las 24 h se borra, se avisa y la bandeja recalcula su último mensaje", async ({ at, doble, t0, chat, fallido, uno }) => {
    const m = await fallido();
    assertEquals((await at.depurarFallidos({ ahoraMs: t0 + DIA - MIN })).borrados, []);
    assert(await uno(m.id));
    const r = await at.depurarFallidos({ ahoraMs: t0 + DIA });
    assertEquals(r.borrados, [{ id: m.id, iempresa: "acme", ichat: chat.id }]);
    assertEquals(await uno(m.id), undefined);
    assertEquals(doble.avisos, [r], "el consumidor recibe los ids borrados una vez");
    const [c] = await at.chats("acme");
    assertEquals(new Date(c!.fhultimo).getTime(), t0);
  });

  prueba("si el cliente vuelve a escribir, el plazo se corre; un aviso viejo no lo acorta", async ({ at, t0, chat, escribe, fallido, uno }) => {
    const m = await fallido();
    await escribe("w2", t0 + 5 * 60 * MIN);
    await escribe("w-tarde", t0 - 60 * MIN);
    const [v] = await at.ventanas("acme", [chat.id], t0 + DIA);
    assertEquals([v!.fhcliente, v!.fhvence, v!.vencida], [new Date(t0 + 5 * 60 * MIN).toISOString(), new Date(t0 + DIA + 5 * 60 * MIN).toISOString(), false]);
    const [fila] = await at.chats("acme");
    assertEquals(new Date(fila!.fhventana!).getTime(), t0 + DIA + 5 * 60 * MIN);
    assertEquals((await at.ventanas("zeta", [chat.id])).length, 0, "la ventana de otra empresa no se ve");
    await at.depurarFallidos({ ahoraMs: t0 + DIA });
    assert(await uno(m.id));
    await at.depurarFallidos({ ahoraMs: t0 + DIA + 5 * 60 * MIN });
    assertEquals(await uno(m.id), undefined);
  });

  prueba("si el cliente escribe mientras se busca la evidencia, el mensaje se queda", async ({ at, doble, t0, escribe, fallido, uno }) => {
    const m = await fallido();
    doble.evidencia = async () => {
      await escribe("w2", t0 + 5 * 60 * MIN);
      return { que: "no_salio" };
    };
    assertEquals((await at.depurarFallidos({ ahoraMs: t0 + DIA })).borrados, []);
    assert(await uno(m.id));
  });

  prueba("si el canal registra que salió se corrige su estado y su hora; sin prueba, se queda", async ({ at, doble, t0, fallido, uno }) => {
    const salio = await fallido("salió");
    const duda = await fallido("duda");
    const rota = await fallido("rota");
    const fh = new Date(t0 + 2 * MIN).toISOString();
    doble.evidencia = (m) => {
      if (m.id === salio.id) return { que: "salio", iexterno: "wamid.real", estado: "entregado", fh };
      if (m.id === duda.id) return { que: "sin_prueba" };
      throw new Error("registro ilegible");
    };
    const r = await at.depurarFallidos({ ahoraMs: t0 + DIA });
    assertEquals([r.revisados, r.borrados.length, r.recuperados.map((x) => x.id), r.sinPrueba], [3, 0, [salio.id], 2]);
    const m = await uno(salio.id);
    assertEquals([m?.estado, externo(m), error(m), motivo(m), m?.fhenvio], ["entregado", "wamid.real", null, null, fh]);
    assertEquals([(await uno(duda.id))?.estado, (await uno(rota.id))?.estado], ["fallido", "fallido"]);
  });

  prueba("un reintento durante la limpieza no pierde el mensaje ni lo envía dos veces", async ({ at, doble, t0, fallido, uno }) => {
    const sale = await fallido("sale");
    const falla = await fallido("falla otra vez");
    doble.entregas = 0;
    doble.entregar = (m) => {
      if (m.id === falla.id) throw new Error("otra vez no");
      return { iexterno: "ok" };
    };
    doble.evidencia = async (m) => {
      await at.reintentar("acme", "ana", { id: m.id }, t0 + MIN);
      return { que: "no_salio" };
    };
    assertEquals((await at.depurarFallidos({ ahoraMs: t0 + DIA })).borrados, []);
    assertEquals(doble.entregas, 2);
    assertEquals([(await uno(sale.id))?.estado, (await uno(falla.id))?.estado, (await uno(falla.id))?.intentos], ["enviado", "fallido", 2]);
  });

  prueba("la limpieza no toca entrantes, enviados ni `sin_confirmar`, y recorre todos los lotes", async ({ at, doble, t0, chat, enviar, fallido }) => {
    const enviado = await enviar();
    doble.entregar = () => { throw new DOMException("corte", "AbortError"); };
    const duda = await enviar();
    for (let i = 0; i < 5; i++) await fallido(`f${i}`);
    const r = await at.depurarFallidos({ ahoraMs: t0 + 30 * DIA, lote: 2 });
    assertEquals(r.borrados.length, 5);
    assertEquals((await at.mensajes("acme", chat.id)).map((m) => [m.direccion, m.estado]), [["entrante", "recibido"], ["saliente", "enviado"], ["saliente", "sin_confirmar"]]);
    assertEquals([enviado.estado, duda.estado], ["enviado", "sin_confirmar"]);
  });

  prueba("sin nada que preguntar al canal no se borra nada", async ({ db, t0, fallido, uno }) => {
    const m = await fallido();
    const sinEvidencia = crearAtencion({ db, cfg: {}, services: {} });
    const r = await sinEvidencia.depurarFallidos({ ahoraMs: t0 + DIA });
    assertEquals([r.borrados.length, r.sinPrueba], [0, 1]);
    assert(await uno(m.id));
  });

  prueba("lo que se quedó en camino pasa a `sin_confirmar`; un reintento reciente no cuenta como interrumpido", async ({ db, at, t0, enviar, fallido, uno }) => {
    const m = await enviar();
    const reciente = await fallido();
    await sql`update ${sql.table(TABLA)} set ${sql.ref("estado")} = 'pendiente' where ${sql.ref("id")} = ${m.id}`.execute(db.kysely);
    await sql`update ${sql.table(ENTREGAS)} set ${sql.ref("estado")} = 'pendiente', ${sql.ref("iexterno")} = null where ${sql.ref("imensaje")} in (${m.id}, ${reciente.id})`.execute(db.kysely);
    await sql`update ${sql.table(TABLA)} set ${sql.ref("estado")} = 'pendiente', ${sql.ref("fhintento")} = ${new Date(t0 + 9 * MIN).toISOString()} where ${sql.ref("id")} = ${reciente.id}`.execute(db.kysely);
    assertEquals((await at.marcarInterrumpidos({ ahoraMs: t0 + 4 * MIN })).marcados, []);
    assertEquals((await at.marcarInterrumpidos({ ahoraMs: t0 + 10 * MIN })).marcados.map((x) => x.id), [m.id]);
    assertEquals([(await uno(m.id))?.estado, motivo(await uno(m.id)), (await uno(reciente.id))?.estado], ["sin_confirmar", "interrumpido", "pendiente"]);
  });

  prueba("el estado solo avanza; «entregado» corrige un fallido y la hora real recoloca el chat", async ({ at, t0, fallido, uno }) => {
    const m = await fallido();
    assertEquals(await at.avanzarEstado(m.id, "entregado"), true);
    assertEquals([(await uno(m.id))?.estado, motivo(await uno(m.id))], ["entregado", null]);
    for (const atras of ["enviado", "fallido", "entregado", "inventado"]) assertEquals(await at.avanzarEstado(m.id, atras), false, atras);
    assertEquals(await at.avanzarEstado(m.id, "leido"), true);
    const fh = new Date(t0 + 3 * MIN).toISOString();
    assertEquals([await at.fijarHora(m.id, fh), await at.fijarHora(m.id, fh)], [true, false]);
    assertEquals(new Date((await at.chats("acme"))[0]!.fhultimo).toISOString(), fh);
  });

  prueba("la migración corre sobre una base con datos, de antes de los reintentos, y no pierde filas", async ({ db, at, chat, enviar, fallido }) => {
    await enviar("uno");
    await fallido("dos");
    const antes = await at.mensajes("acme", chat.id);
    // La tabla como era: sin intentos ni horas de envío, con el contenido y el identificador del canal en la cabecera.
    await sql`drop index if exists ${sql.id("ix_com_atencion_mensajes_estado")}`.execute(db.kysely);
    for (const col of ["v", "fhenvio", "jcrudo", "intentos", "fhintento"]) await sql`alter table ${sql.table(TABLA)} drop column ${sql.id(col)}`.execute(db.kysely);
    for (const col of ["jcontenido", "iexterno", "error"]) await sql`alter table ${sql.table(TABLA)} add column ${sql.id(col)} text`.execute(db.kysely);
    for (const m of antes) await sql`update ${sql.table(TABLA)} set ${sql.ref("iexterno")} = ${externo(m)}, ${sql.ref("error")} = ${error(m)} where ${sql.ref("id")} = ${m.id}`.execute(db.kysely);
    await sql`drop table ${sql.table(ENTREGAS)}`.execute(db.kysely);
    const nuevo = crearAtencion({ db, cfg: {}, services: {} });
    await nuevo.seed();
    await nuevo.seed();
    const despues = await nuevo.mensajes("acme", chat.id);
    const claves = (m: MensajeAtencion) => [m.id, m.texto, m.estado, externo(m), error(m)];
    assertEquals(despues.map(claves), antes.map(claves));
    assertEquals(despues.map((m) => m.intentos ?? null), [null, 1, 1], "los salientes cuentan un intento; los entrantes, ninguno");
    assertEquals(new Date(despues[1]!.fhintento!).getTime(), new Date(despues[1]!.fhcre).getTime());
  });

  prueba("la limpieza se declara como tarea cada 10 minutos y su línea no lleva contenido", async ({ at, fallido }) => {
    await fallido("texto privado");
    const [t] = at.tareas();
    assertEquals([t!.nombre, t!.cron], ["atencion:depurar-fallidos", "*/10 * * * *"]);
    const lineas: string[] = [];
    const info = console.info;
    console.info = (...a: unknown[]) => void lineas.push(a.join(" "));
    try {
      await t!.handler();
    } finally {
      console.info = info;
    }
    assertEquals(lineas.length, 1);
    assert(!lineas[0]!.includes("texto privado"));
  });
}
