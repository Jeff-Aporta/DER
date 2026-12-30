/**
 * Messenger e Instagram como canales de atención: el cliente escribe y la Suite contesta por los dos, cada canal solo
 * admite los tipos que permite, la ventana de 24 h cierra la salida (y se dice por qué, sin ofrecer reintentar) y
 * WhatsApp y Telegram siguen exactamente como estaban.
 */
import { assertEquals, assertExists, assertRejects } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import type { MensajeAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { CANALES_CON_VENTANA, CAPACIDADES, crearAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";

const MOTORES = [["sqlite", () => sqliteDatabase()], ["pglite", () => pgliteDatabase()]] as const;
const HORA = 3_600_000;
/** Hace 30 h: la ventana de 24 h ya está cerrada. */
const VIEJO = new Date(Date.now() - 30 * HORA).toISOString();

/** Un plugin con los cuatro canales de una empresa y una bandeja que anota lo entregado. */
async function montar(fabrica: () => ReturnType<typeof sqliteDatabase>) {
  registry.secure(null);
  const db = fabrica();
  const entregados: { canal: string; texto: string | null }[] = [];
  const at = crearAtencion({
    db,
    cfg: {
      canales: [
        { iempresa: "acme", canal: "messenger", icuenta: "m-1", nombre: "Pagina Acme" },
        { iempresa: "acme", canal: "instagram", icuenta: "ig-1", nombre: "Instagram Acme" },
        { iempresa: "acme", canal: "whatsapp", icuenta: "wa-1", nombre: "WhatsApp Acme" },
        { iempresa: "acme", canal: "telegram", icuenta: "tg-1", nombre: "Telegram Acme" },
      ],
    },
    services: {
      entregar: (canal: { canal: string }, _cl: unknown, m: MensajeAtencion) => {
        if (m.texto === "romper") throw new Error("el canal lo rechazo");
        entregados.push({ canal: canal.canal, texto: m.texto });
        return { iexterno: `ext-${entregados.length}` };
      },
    },
  });
  await at.seed();
  const escribe = (canal: "messenger" | "instagram" | "whatsapp" | "telegram", icuenta: string, id: string, fh?: string, cliente = `cli-${canal}`) =>
    at.registrarEntrante({
      canal,
      icuenta,
      cliente: { iexterno: cliente, nombre: "Cliente" },
      mensaje: { iexterno: id, texto: "Hola", ...(fh === undefined ? {} : { fh }) },
    });
  return { db, at, entregados, escribe, cerrar: async () => { registry.secure(null); await db.destroy(); } };
}

for (const [motor, fabrica] of MOTORES) {
  Deno.test(`atencion meta (${motor}): por Messenger y por Instagram entra el mensaje y sale la respuesta`, async () => {
    const { at, entregados, escribe, cerrar } = await montar(fabrica);
    try {
      const meta = await escribe("messenger", "m-1", "mid.1");
      const ig = await escribe("instagram", "ig-1", "ig.1");
      assertEquals([meta.canal?.canal, ig.canal?.canal], ["messenger", "instagram"]);
      assertEquals([meta.mensaje?.direccion, meta.mensaje?.origen], ["entrante", "cliente"]);
      const m1 = await at.enviar("acme", { ichat: meta.chat!.id, texto: "Te ayudo", iusuario: "ana" });
      const m2 = await at.enviar("acme", { ichat: ig.chat!.id, texto: "Te ayudo", iusuario: "ana" });
      assertEquals([m1.estado, m2.estado], ["enviado", "enviado"]);
      assertEquals(entregados.map((e) => e.canal), ["messenger", "instagram"]);
      assertEquals((await at.mensajes("acme", meta.chat!.id)).map((m) => m.direccion), ["entrante", "saliente"]);
      assertEquals((await at.mensajes("acme", ig.chat!.id)).length, 2);
    } finally {
      await cerrar();
    }
  });

  Deno.test(`atencion meta (${motor}): un tipo que el canal no permite se rechaza y no sale nada`, async () => {
    const { at, entregados, escribe, cerrar } = await montar(fabrica);
    try {
      const meta = await escribe("messenger", "m-1", "mid.1");
      const ig = await escribe("instagram", "ig-1", "ig.1");
      await assertRejects(() => at.enviar("acme", { ichat: meta.chat!.id, tipo: "plantilla", contenido: { n: "x" }, iusuario: "ana" }), Error, "no permite");
      await assertRejects(() => at.enviar("acme", { ichat: meta.chat!.id, tipo: "encuesta", contenido: { p: "?" }, iusuario: "ana" }), Error, "no permite");
      await assertRejects(() => at.enviar("acme", { ichat: ig.chat!.id, tipo: "plantilla", contenido: { n: "x" }, iusuario: "ana" }), Error, "no permite");
      assertEquals(entregados.length, 0, "nada salió al canal");
      assertEquals(CAPACIDADES["messenger"].includes("opciones"), true, "las respuestas rápidas sí valen");
      assertEquals(CAPACIDADES["instagram"].includes("plantilla"), false, "Instagram no admite plantillas");
    } finally {
      await cerrar();
    }
  });

  Deno.test(`atencion meta (${motor}): con la ventana cerrada no sale, se dice por qué y no se ofrece reintentar`, async () => {
    const { at, escribe, cerrar } = await montar(fabrica);
    try {
      const meta = await escribe("messenger", "m-1", "mid.1", VIEJO);
      const ig = await escribe("instagram", "ig-1", "ig.1", VIEJO);
      await assertRejects(() => at.enviar("acme", { ichat: meta.chat!.id, texto: "tarde", iusuario: "ana" }), Error, CANALES_CON_VENTANA["messenger"]);
      await assertRejects(() => at.enviar("acme", { ichat: ig.chat!.id, texto: "tarde", iusuario: "ana" }), Error, CANALES_CON_VENTANA["instagram"]);
      const ventana = (await at.ventanas("acme", [meta.chat!.id]))[0];
      assertExists(ventana, "el chat tiene ventana");
      assertEquals([ventana.vencida, ventana.fhvence !== null], [true, true]);
      // Un envío que el canal rechazó no se puede reintentar: la ventana está cerrada y se dice por qué.
      const otro = await escribe("messenger", "m-1", "mid.2", undefined, "cli-reintento");
      const fallido = await at.enviar("acme", { ichat: otro.chat!.id, texto: "romper", iusuario: "ana" });
      assertEquals(fallido.estado, "fallido", "el canal lo rechazó");
      await assertRejects(() => at.reintentar("acme", "ana", { id: fallido.id }, Date.now() + 30 * HORA), Error, CANALES_CON_VENTANA["messenger"]);
    } finally {
      await cerrar();
    }
  });

  Deno.test(`atencion meta (${motor}): WhatsApp y Telegram quedan como estaban`, async () => {
    const { at, escribe, cerrar } = await montar(fabrica);
    try {
      const wa = await escribe("whatsapp", "wa-1", "w1", VIEJO);
      await assertRejects(() => at.enviar("acme", { ichat: wa.chat!.id, texto: "tarde", iusuario: "ana" }), Error, "ventana de servicio de WhatsApp");
      assertEquals((await at.enviar("acme", { ichat: wa.chat!.id, tipo: "plantilla", contenido: { nombre: "recordatorio" }, iusuario: "ana" })).estado, "enviado");
      // Telegram no tiene ventana: contesta siempre y se puede reintentar.
      const tg = await escribe("telegram", "tg-1", "t1", VIEJO);
      assertEquals((await at.enviar("acme", { ichat: tg.chat!.id, texto: "tarde", iusuario: "ana" })).estado, "enviado");
      assertEquals((await at.enviar("acme", { ichat: tg.chat!.id, tipo: "encuesta", contenido: { p: "¿Cómo te fue?", o: ["bien"] }, iusuario: "ana" })).tipo, "encuesta");
      assertEquals(CAPACIDADES["whatsapp"].includes("plantilla"), true);
      assertEquals(CAPACIDADES["telegram"].includes("plantilla"), false);
    } finally {
      await cerrar();
    }
  });
}
