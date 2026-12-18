/**
 * El plugin `rag`: el índice COMPARTIDO de recuperación (lo que un asistente recupera para contestar).
 *
 * - Indexar es idempotente por (tipo, clave): el mismo documento se actualiza, no se duplica.
 * - El tipo lleva el PREFIJO de familia (`usr.preferencia`): el filtro por familia trae toda la familia.
 * - La búsqueda devuelve el TEXTO (el contexto), no sólo una referencia; y lo que se parece por significado cuando
 *   el consumidor inyecta el motor de embeddings.
 * - El alcance aísla: lo de un usuario no sale para otro; lo que no tiene alcance es compartido.
 * - El id lo genera el MOTOR y es su número en base 36 (`1`, `2`… `z`, `10`…): es el que viaja por la URL.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { ragServer } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-rag/index.ts";
import type { ServiceEmbeddings } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-rag/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Un motor de embeddings de mentira: se parece por las palabras que comparte con la consulta. */
function motorOfMentira(): { servicio: ServiceEmbeddings; textos: Map<string, string> } {
  const textos = new Map<string, string>();
  const service: ServiceEmbeddings = {
    embeber(input) {
      for (const item of input.items) textos.set(`${item.entidad ?? ""}:${item.id ?? ""}`, item.texto);
      return Promise.resolve({});
    },
    buscar(input) {
      const palabras = new Set(input.q.toLowerCase().split(/\W+/).filter(Boolean));
      const results = [...textos.entries()].map(([ref, text]) => {
        const comunes = text.toLowerCase().split(/\W+/).filter((p) => palabras.has(p)).length;
        return { entidad: ref.split(":")[0] ?? "", id: ref.split(":")[1] ?? "", score: comunes > 0 ? 0.9 : 0.2 };
      }).sort((a, b) => b.score - a.score).slice(0, input.limite ?? 10);
      return Promise.resolve({ resultados: results });
    },
    olvidar(entity, ids) {
      for (const id of ids) textos.delete(`${entity}:${id}`);
      return Promise.resolve(0);
    },
  };
  return { servicio: service, textos };
}

/** API con el plugin `rag` (con o sin motor de embeddings). */
async function mountRag(conMotor = false) {
  registry.secure(null);
  const db = sqliteDatabase();
  const motor = motorOfMentira();
  const rag = createServer(ragServer, { db, cfg: {}, services: conMotor ? { embeddings: motor.servicio } : {} });
  const router = createRouter([], { basePath: "/api", plugins: [rag] });
  await router.seed();
  return { db, router, motor, cerrar: async () => { registry.secure(null); await db.destroy(); } };
}

Deno.test("rag: indexar es idempotente por (tipo, clave): actualiza, no duplica", async () => {
  const { router, cerrar: close } = await mountRag();
  try {
    const primero = (await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Habla español" } })).data as { id: string; creado: boolean };
    assertEquals(primero.creado, true);
    const segundo = (await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Habla español y no inglés" } })).data as { id: string; creado: boolean };
    assertEquals(segundo.creado, false, "el mismo tipo y clave actualizan");
    assertEquals(segundo.id, primero.id, "es el mismo documento");
    const list = (await call(router, "GET", "rag/s/documentos")).data as { clave: string; texto: string }[];
    assertEquals(list.length, 1, "no se duplica");
    assertEquals(list[0]?.texto, "Habla español y no inglés", "queda el texto nuevo");
  } finally {
    await close();
  }
});

Deno.test("rag: el tipo lleva el prefijo de familia (el filtro por familia trae toda la familia)", async () => {
  const { router, cerrar: close } = await mountRag();
  try {
    await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Habla español" } });
    await call(router, "POST", "rag/documento", { body: { tipo: "usr.interaccion", clave: "2026-11-30", texto: "Habla poco inglés" } });
    await call(router, "POST", "rag/documento", { body: { tipo: "cat.producto", clave: "pizza", texto: "Pizza de pepperoni" } });
    const family = (await call(router, "POST", "rag/s/buscar", { body: { q: "habla", tipos: ["usr"] } })).data as { resultados: { tipo: string }[] };
    assertEquals(family.resultados.map((r) => r.tipo).sort(), ["usr.interaccion", "usr.preferencia"], "la familia trae sus dos tipos");
    const exacto = (await call(router, "POST", "rag/s/buscar", { body: { q: "habla", tipos: ["usr.preferencia"] } })).data as { resultados: { tipo: string }[] };
    assertEquals(exacto.resultados.map((r) => r.tipo), ["usr.preferencia"], "el tipo exacto trae sólo el suyo");
    const other = (await call(router, "POST", "rag/s/buscar", { body: { q: "habla", tipos: ["cat"] } })).data as { resultados: unknown[] };
    assertEquals(other.resultados.length, 0, "la familia de los productos no trae los de los usuarios");
    // un tipo sin familia (sin prefijo) no es un tipo: se rechaza
    const malo = await call(router, "POST", "rag/documento", { body: { tipo: "preferencia", clave: "x", texto: "sin familia" } });
    assertEquals(malo.status, 400);
  } finally {
    await close();
  }
});

Deno.test("rag: la búsqueda devuelve el texto (el contexto), no sólo una referencia", async () => {
  const { router, cerrar: close } = await mountRag();
  try {
    await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", titulo: "Idioma", texto: "Habla español de Colombia" } });
    const search = (await call(router, "POST", "rag/s/buscar", { body: { q: "español" } })).data as { resultados: { texto: string; titulo: string; origen: string }[] };
    assertEquals(search.resultados.length, 1);
    assertEquals(search.resultados[0]?.texto, "Habla español de Colombia", "vuelve el texto del documento");
    assertEquals(search.resultados[0]?.titulo, "Idioma");
    assertEquals(search.resultados[0]?.origen, "texto");
  } finally {
    await close();
  }
});

Deno.test("rag: el alcance aísla (lo de un usuario no sale para otro; lo compartido sí)", async () => {
  const { router, cerrar: close } = await mountRag();
  try {
    await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Ana habla español", iusuario: "ana" } });
    await call(router, "POST", "rag/documento", { body: { tipo: "cat.producto", clave: "pizza", texto: "La casa habla de pizza" } });
    const ofAna = (await call(router, "POST", "rag/s/buscar", { body: { q: "habla", iusuario: "ana" } })).data as { resultados: { texto: string }[] };
    assert(ofAna.resultados.some((r) => r.texto.includes("Ana")), "la de Ana sale");
    assert(ofAna.resultados.some((r) => r.texto.includes("casa")), "lo compartido sale también");
    const ofBeto = (await call(router, "POST", "rag/s/buscar", { body: { q: "habla", iusuario: "beto" } })).data as { resultados: { texto: string }[] };
    assert(!ofBeto.resultados.some((r) => r.texto.includes("Ana")), "lo de Ana no sale para Beto");
    assert(ofBeto.resultados.some((r) => r.texto.includes("casa")), "lo compartido sigue saliendo");
  } finally {
    await close();
  }
});

Deno.test("rag: con motor de embeddings, la búsqueda trae lo que se parece (y su texto)", async () => {
  const { router, motor, cerrar: close } = await mountRag(true);
  try {
    await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Quiere que le hablen en español" } });
    await call(router, "POST", "rag/documento", { body: { tipo: "cat.producto", clave: "pizza", texto: "Pizza de pepperoni" } });
    assertEquals(motor.textos.size, 2, "el motor recibe los documentos indexados");
    // la pregunta NO aparece literally en el texto de la pizza: sale por parecido
    const search = (await call(router, "POST", "rag/s/buscar", { body: { q: "hablar español" } })).data as { semantica: boolean; resultados: { texto: string; origen: string }[] };
    assertEquals(search.semantica, true, "la búsqueda fue por significado");
    const porPalabra = search.resultados.filter((r) => r.texto.includes("español"));
    assertEquals(porPalabra.length, 1, "el que habla de español sale");
    const pizza = search.resultados.find((r) => r.texto.includes("pepperoni"));
    assert(pizza, "el documento parecido también sale, con su texto");
    assertEquals(pizza?.origen, "embedding");
  } finally {
    await close();
  }
});

Deno.test("rag: olvidar saca el documento del índice (y del motor de embeddings)", async () => {
  const { router, motor, cerrar: close } = await mountRag(true);
  try {
    const creado = (await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Habla español" } })).data as { id: string };
    const borrado = await call(router, "DELETE", `rag/documento/${creado.id}`);
    assertEquals(borrado.status, 200);
    const search = (await call(router, "POST", "rag/s/buscar", { body: { q: "español" } })).data as { resultados: unknown[] };
    assertEquals(search.resultados.length, 0, "ya no se recupera");
    assertEquals(motor.textos.size, 0, "el motor tampoco lo guarda");
    // un id que no existe: 404
    const nada = await call(router, "DELETE", "rag/documento/9999");
    assertEquals(nada.status, 404);
  } finally {
    await close();
  }
});

Deno.test("rag: el id lo genera el motor en base 36 (es el que viaja por la URL)", async () => {
  const { router, cerrar: close } = await mountRag();
  try {
    const creado = (await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Habla español" } })).data as { id: string };
    assertEquals(creado.id, "1", "el motor genera el id: su número en base 36");
    const borrado = await call(router, "DELETE", `rag/documento/${creado.id}`);
    assertEquals(borrado.status, 200, "el id en base 36 borra el documento");
    // un id que NO es base 36: 400
    const malo = await call(router, "DELETE", "rag/documento/no-es-base-36");
    assertEquals(malo.status, 400, "un id que no es base 36 se rechaza");
  } finally {
    await close();
  }
});

Deno.test("rag: sin motor de embeddings el índice funciona igual (por texto)", async () => {
  const { router, motor, cerrar: close } = await mountRag(false);
  try {
    await call(router, "POST", "rag/documento", { body: { tipo: "usr.preferencia", clave: "idioma", texto: "Habla español" } });
    assertEquals(motor.textos.size, 0, "sin motor no hay vectores");
    const search = (await call(router, "POST", "rag/s/buscar", { body: { q: "español" } })).data as { semantica: boolean; resultados: unknown[] };
    assertEquals(search.semantica, false);
    assertEquals(search.resultados.length, 1);
  } finally {
    await close();
  }
});
