/**
 * El CONTRATO del mensaje: qué se admite, qué se rechaza y con qué ruta, qué cabe en cada canal y cómo se deriva el estado.
 * Es puro: lo mismo que corre en el navegador, el API y el agente.
 */
import { assert, assertEquals } from "@std/assert";
import { z } from "zod";
import type { Contenido, Entrega } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { ajustarA, atencionPlugin, CAPACIDADES, entregasVigentes, estadoDeEntregas, tipoDe, ZCapacidades, ZContenido, ZEventoMensaje, ZMensaje, ZMensajeNuevo, ZPropuesta } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/index.ts";
import { schemaMeta } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import { defineSchema } from "@Jeff-Aporta/DER/index.ts";
import * as publicado from "@Jeff-Aporta/DER/dist/contrato/mensaje.js";
import { artefactos, CARPETA } from "@Jeff-Aporta/DER/agents/scripts/construccion/contrato-construir.ts";

const COMPLETO: Contenido = {
  texto: "¿Cuál prefieres?",
  archivos: [{ iarchivo: "a1", clase: "imagen", pie: "La carta", mime: "image/png", bytes: 1000 }],
  opciones: [{ titulo: "Pizza" }, { titulo: "Pasta", descripcion: "Con salsa" }, { titulo: "Otra", seccion: "Más" }],
  cobro: { ipedido: "p1", valor: 25000, moneda: "COP", asume: "cliente" },
};
const rutas = (r: { success: boolean; error?: unknown }): string[] => ((r.error as { issues?: { path: PropertyKey[] }[] } | undefined)?.issues ?? []).map((i) => i.path.join("."));

Deno.test("contrato: un mensaje con imagen, opciones y cobro vale; el que no trae nada, no", () => {
  assertEquals(ZContenido.parse(COMPLETO), COMPLETO);
  for (const vacio of [{}, { texto: "   " }, { archivos: [], opciones: [] }, { ireply: "m1" }]) assert(!ZContenido.safeParse(vacio).success, JSON.stringify(vacio));
});

Deno.test("contrato: es estricto y el error dice la ruta exacta", () => {
  assert(!ZContenido.safeParse({ texto: "x", jcontenido: {} }).success);
  assertEquals(rutas(ZContenido.safeParse({ texto: "x", opciones: [{ titulo: "a" }, { titulo: "b" }, { titulo: " " }] })), ["opciones.2.titulo"]);
  assertEquals(rutas(ZContenido.safeParse({ texto: "x", archivos: [{ iarchivo: "a", clase: "gif" }] })), ["archivos.0.clase"]);
  assert(!ZContenido.safeParse({ texto: "x", archivos: [{ iarchivo: "a", clase: "imagen", url: "https://x" }] }).success, "un archivo es su identificador, nunca una URL");
  assertEquals(rutas(ZContenido.safeParse({ cobro: { ...COMPLETO.cobro, valor: 0 } })), ["cobro.valor"]);
  assertEquals(rutas(ZContenido.safeParse({ ubicacion: { lat: 91, lng: 0 } })), ["ubicacion.lat"]);
  assertEquals(rutas(ZContenido.safeParse({ ubicacion: { lat: 0, lng: 181 } })), ["ubicacion.lng"]);
});

Deno.test("contrato: las opciones necesitan un texto y una reacción va sola", () => {
  assertEquals(rutas(ZContenido.safeParse({ opciones: [{ titulo: "a" }] })), ["texto"]);
  assert(ZContenido.safeParse({ reaccion: { idestino: "m1", emoji: "👍" } }).success);
  assertEquals(rutas(ZContenido.safeParse({ texto: "x", reaccion: { idestino: "m1", emoji: "👍" } })), ["reaccion"]);
});

Deno.test("contrato: lo nuevo pide el chat y la propuesta trae su motivo y sus fuentes, con las mismas reglas", () => {
  assert(!ZMensajeNuevo.safeParse(COMPLETO).success);
  assert(ZMensajeNuevo.safeParse({ ...COMPLETO, ichat: "c1" }).success);
  assert(!ZMensajeNuevo.safeParse({ ichat: "c1" }).success);
  assert(ZPropuesta.safeParse({ ...COMPLETO, motivo: "pidió la carta", fuentes: [{ dato: "Pizza 25.000", origen: "productos", iorigen: "7" }] }).success);
  assert(!ZPropuesta.safeParse({ motivo: "nada que decir" }).success);
});

Deno.test("contrato: ajustarA dice qué no cabe y por qué, sin enviar nada", () => {
  const wa = CAPACIDADES.whatsapp;
  assertEquals(ajustarA(COMPLETO, wa), []);
  const falta = (c: Contenido, cap = wa) => ajustarA(c, cap).map((f) => f.ruta);
  assertEquals(falta({ texto: "x".repeat(4097) }), ["texto"]);
  assertEquals(falta({ texto: "x".repeat(1025), opciones: [{ titulo: "a" }] }), ["texto"], "con opciones cabe menos texto");
  assertEquals(falta({ texto: "x", opciones: [{ titulo: "a" }, { titulo: "x".repeat(25), descripcion: "y".repeat(73) }] }), ["opciones[1].titulo", "opciones[1].descripcion"]);
  assertEquals(falta({ texto: "x", opciones: Array.from({ length: 11 }, () => ({ titulo: "a" })) }), ["opciones"]);
  assertEquals(falta({ archivos: [{ iarchivo: "a", clase: "imagen", bytes: 6 * 1024 * 1024, pie: "p".repeat(1025) }] }), ["archivos[0].bytes", "archivos[0].pie"]);
  const nada = ZCapacidades.parse({ ...wa, archivos: { ...wa.archivos, sticker: 0 }, opciones: { maximo: 0, titulo: 0, descripcion: 0 }, cobro: false, ubicacion: false, contactos: false, reaccion: false, cita: false });
  assertEquals(falta({ archivos: [{ iarchivo: "a", clase: "sticker" }], cobro: COMPLETO.cobro, ubicacion: { lat: 1, lng: 1 }, contactos: [{ nombre: "Ana", telefono: "1" }], ireply: "m1" }, nada), ["archivos[0].clase", "cobro", "ubicacion", "contactos", "ireply"]);
  assertEquals(falta({ reaccion: { idestino: "m", emoji: "👍" } }, nada), ["reaccion"]);
});

Deno.test("contrato: el tipo sale del contenido", () => {
  assertEquals([tipoDe(COMPLETO), tipoDe({ ...COMPLETO, cobro: null }), tipoDe({ archivos: [{ iarchivo: "a", clase: "audio" }] }), tipoDe({ texto: "x" })], ["cobro", "opciones", "audio", "texto"]);
});

Deno.test("contrato: el estado es el del envío menos avanzado, y de cada parte cuenta su último intento", () => {
  const e = (orden: number, intento: number, estado: Entrega["estado"]) => ({ orden, intento, estado });
  assertEquals(estadoDeEntregas([]), null);
  assertEquals(estadoDeEntregas([e(1, 1, "leido"), e(2, 1, "entregado"), e(3, 1, "enviado")]), "enviado");
  assertEquals(estadoDeEntregas([e(1, 1, "leido"), e(2, 1, "fallido")]), "fallido");
  assertEquals(estadoDeEntregas([e(1, 1, "leido"), e(2, 1, "fallido"), e(2, 2, "entregado")]), "entregado");
  assertEquals(entregasVigentes([e(2, 2, "enviado"), e(2, 1, "fallido"), e(1, 1, "leido")]), [e(1, 1, "leido"), e(2, 2, "enviado")]);
});

Deno.test("contrato: cada campo del mensaje sale de su tabla (quitar una columna lo rompe)", () => {
  const def = atencionPlugin.entities!["mensajes"]!;
  const meta = schemaMeta(defineSchema(def.schema));
  const esperado = [...Object.keys(meta.columns).filter((c) => c !== "jcrudo"), ...Object.keys(meta.relations)].sort();
  assertEquals(Object.keys(ZMensaje.shape).sort(), esperado);
});

Deno.test("contrato: los eventos en vivo son nuevo, estado y borrado", () => {
  assert(ZEventoMensaje.safeParse({ evento: "borrado", id: "m1", ichat: "c1" }).success);
  assert(ZEventoMensaje.safeParse({ evento: "estado", id: "m1", ichat: "c1", estado: "leido", entregas: [] }).success);
  assert(!ZEventoMensaje.safeParse({ evento: "estado", id: "m1", ichat: "c1", estado: "volando", entregas: [] }).success);
  assert(!ZEventoMensaje.safeParse({ evento: "nuevo", mensaje: { id: "m1" } }).success);
});

Deno.test("contrato publicado: el módulo, los tipos y el JSON Schema de la CDN están al día con el código", async () => {
  const pub = publicado as unknown as { ajustarA: typeof ajustarA; ZContenido: typeof ZContenido; CAPACIDADES: typeof CAPACIDADES };
  assertEquals(pub.CAPACIDADES, CAPACIDADES);
  assert(pub.ZContenido.safeParse(COMPLETO).success && !pub.ZContenido.safeParse({}).success);
  assertEquals(pub.ajustarA({ texto: "x".repeat(4097) }, pub.CAPACIDADES.whatsapp).length, 1);
  const formas = { ZContenido, ZMensajeNuevo, ZPropuesta, ZMensaje, ZEventoMensaje, ZCapacidades };
  for (const [nombre, zod] of Object.entries(formas)) assertEquals(z.toJSONSchema((publicado as unknown as typeof formas)[nombre as keyof typeof formas], { io: "input" }), z.toJSONSchema(zod, { io: "input" }), `mensaje.js está viejo en ${nombre}: corre «deno task contrato:build»`);
  for (const [nombre, texto] of Object.entries(await artefactos())) assertEquals(await Deno.readTextFile(new URL(nombre, CARPETA)), texto, `${nombre} está viejo: corre «deno task contrato:build»`);
});
