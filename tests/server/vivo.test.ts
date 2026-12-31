/**
 * El aviso en vivo de una entidad (`vivo`): lo que declara en su JSON y lo que sale al escribir.
 *
 * Lo que se comprueba (el QUÉ, no el CÓMO):
 *
 *   VIVO-01 (a) una entidad sin `vivo` no avisa de nada
 *   VIVO-02 (b) al guardar avisa: la entidad, la accion, el id y solo lo que declara (`lleva`)
 *   VIVO-03 (c) en un lote hay UN aviso, con los ids de todos los registros
 *   VIVO-04 (d) `si`: solo avisa si cambió alguno de esos campos
 *   VIVO-05 (e) una transaccion que se deshace no avisa; la que se confirma, avisa
 *   VIVO-06 (f) si avisar falla, la escritura queda y se registra el error
 *   VIVO-07 (g) al arrancar: la accion que no existe, el `lleva` con un campo que no existe y el aviso sin permiso
 *   VIVO-08 (h) el filtro de filas de la entidad tambien filtra el aviso
 *   VIVO-09 (i) la doc de la entidad enseña que avisa y a quien
 */
import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import { b36, defineEntity, defineSchema, listar, pk, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import type { AvisoVivo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createRouter, ServerController, subscribeNotices } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

// ------------------------------------------------------------------ las entidades de ejemplo

const CasoSchema = defineSchema({
  columns: {
    icaso: { type: "string", pk, b36, length: 40, listar },
    titulo: { type: "string", length: 100, nullable: false, listar },
    estado: { type: "string", length: 20, default: "abierto" },
    visible: { type: "bool", default: true },
  },
});

/** El caso (la entidad que avisa: declara que avisa, que lleva y que protege). */
export class Caso extends pojoOf(CasoSchema) {}

/** El caso avisa al crear y al cambiar, y su filtro de filas (el `preGet`) tambien filtra el aviso. */
export const CasoEntity = defineEntity({
  pojo: Caso,
  singular: "casovivo",
  plural: "casosvivo",
  vivo: {
    lee: ["get", "list"],
    avisa: { post: { lleva: ["estado"] }, put: { lleva: ["estado"], si: ["estado"] } },
    ve: "get",
    sala: ["empresa"],
  },
  hooks: {
    preGet(fila) {
      return fila.visible ? null : "no se ve";
    },
  },
});

const NotaSchema = defineSchema({
  columns: {
    inota: { type: "string", pk, b36, length: 40, listar },
    texto: { type: "string", length: 100, nullable: false, listar },
  },
});

/** La nota (la entidad que NO declara `vivo`): por defecto, no avisa de nada). */
export class Nota extends pojoOf(NotaSchema) {}

/** La nota no declara `vivo`: escribir en ella no avisa de nada. */
export const NotaEntity = defineEntity({
  pojo: Nota,
  singular: "notavivo",
  plural: "notasvivo",
});

// ------------------------------------------------------------------ el utillaje

/** Los avisos que llegan al canal mientras dura la prueba. */
function escuchaAvisos(): { avisos: AvisoVivo[]; parar: () => void } {
  const avisos: AvisoVivo[] = [];
  const parar = subscribeNotices((aviso) => {
    avisos.push(aviso);
  });
  return { avisos, parar };
}

/** El API de prueba: la base, el controller del caso y el de la nota. */
async function setup() {
  const db = sqliteDatabase();
  const casos = new ServerController(CasoEntity, { db, table: "vivo_casos", register: false, security: { actions: { get: "casos.ver", post: "casos.crear", put: "casos.editar" } } });
  const notas = new ServerController(NotaEntity, { db, table: "vivo_notas", register: false });
  await casos.seed();
  await notas.seed();
  return { db, casos, notas };
}

// ------------------------------------------------------------------ las pruebas

Deno.test("vivo: una entidad sin `vivo` no avisa de nada; la que lo declara, avisa al guardar", async () => {
  const { db, casos, notas } = await setup();
  const { avisos, parar } = escuchaAvisos();
  try {
    await notas.post(notas.pojo({ texto: "esto no se anuncia" }));
    assertEquals(avisos.length, 0, "una entidad sin `vivo` no avisa");
    const guardado = await casos.post(casos.pojo({ titulo: "El primero" }));
    assertEquals(avisos.length, 1);
    assertEquals(avisos[0], { entidad: "casosvivo", accion: "post", ve: "get", id: String(guardado.icaso), lleva: { estado: "abierto" }, sala: ["empresa"] });
  } finally {
    parar();
    await db.destroy();
  }
});

Deno.test("vivo: en un lote hay un aviso, con los ids de todos los registros", async () => {
  const { db, casos } = await setup();
  const { avisos, parar } = escuchaAvisos();
  try {
    const guardados = await casos.postList([{ titulo: "A" }, { titulo: "B" }]);
    assertEquals(avisos.length, 1, "un lote, un aviso");
    assertEquals(avisos[0]?.ids, guardados.map((g) => g.icaso));
    assertEquals(avisos[0]?.lleva, [{ estado: "abierto" }, { estado: "abierto" }]);
    assertEquals(avisos[0]?.id, undefined, "en un lote no hay un id suelto, hay ids");
  } finally {
    parar();
    await db.destroy();
  }
});

Deno.test("vivo: `si` avisa solo si cambió alguno de esos campos", async () => {
  const { db, casos } = await setup();
  const { avisos, parar } = escuchaAvisos();
  try {
    const guardado = await casos.post(casos.pojo({ titulo: "A" }));
    assertEquals(avisos.length, 1, "crear avisa");
    await casos.put(casos.pojo({ icaso: guardado.icaso, titulo: "otro titulo" }));
    assertEquals(avisos.length, 1, "cambiar un campo que no está en `si` no avisa");
    await casos.put(casos.pojo({ icaso: guardado.icaso, estado: "cerrado" }));
    assertEquals(avisos.length, 2, "cambiar un campo de `si` avisa");
    assertEquals(avisos[1], { entidad: "casosvivo", accion: "put", ve: "get", id: String(guardado.icaso), lleva: { estado: "cerrado" }, sala: ["empresa"] });
  } finally {
    parar();
    await db.destroy();
  }
});

Deno.test("vivo: una transaccion que se deshace no avisa; la que se confirma, avisa", async () => {
  const { db, casos } = await setup();
  const { avisos, parar } = escuchaAvisos();
  try {
    await assertRejects(
      () => db.transaction(async (tx) => {
        await casos.post(casos.pojo({ titulo: "se deshace" }), tx);
        throw new Error("la transaccion se deshace");
      }),
      Error,
      "la transaccion se deshace",
    );
    assertEquals(avisos.length, 0, "lo que se deshace no avisa");
    assertEquals((await casos.list()).length, 0, "y la escritura tampoco quedo");
    await db.transaction(async (tx) => {
      await casos.post(casos.pojo({ titulo: "queda" }), tx);
    });
    assertEquals(avisos.length, 1, "lo que se confirma avisa");
  } finally {
    parar();
    await db.destroy();
  }
});

Deno.test("vivo: si avisar falla, la escritura queda y se registra el error", async () => {
  const { db, casos } = await setup();
  const errors: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    errors.push(args.map((a) => String(a)).join(" "));
  };
  const parar = subscribeNotices(() => {
    throw new Error("el canal no esta");
  });
  try {
    await casos.post(casos.pojo({ titulo: "A" }));
    assertEquals((await casos.list()).length, 1, "la escritura queda");
    assertEquals(errors.length, 1, "el error se registra");
    assert(errors[0]?.includes("no se pudo avisar"), "el error dice que no se pudo avisar");
  } finally {
    parar();
    console.error = original;
    await db.destroy();
  }
});

Deno.test("vivo: al arrancar, la accion que no existe y el campo que no existe son error", async () => {
  const db = sqliteDatabase();
  try {
    const malaAccion = defineEntity({
      pojo: Caso,
      singular: "casovivomalo",
      plural: "casosvivomalo",
      vivo: { lee: ["borrar"] },
    });
    assertThrows(
      () => new ServerController(malaAccion, { db, table: "vivo_mala_accion", register: false }),
      Error,
      "no existe",
    );
    const badField = defineEntity({
      pojo: Caso,
      singular: "casovivomalo2",
      plural: "casosvivomalo2",
      vivo: { avisa: { post: { lleva: ["inventado"] } } },
    });
    assertThrows(
      () => new ServerController(badField, { db, table: "vivo_mal_campo", register: false }),
      Error,
      "no existe",
    );
  } finally {
    await db.destroy();
  }
});

Deno.test("vivo: al arrancar, un aviso sin permiso es error", async () => {
  const db = sqliteDatabase();
  try {
    const casos = new ServerController(CasoEntity, { db, table: "vivo_sin_permiso", register: false });
    assertThrows(
      () => createRouter([casos], { basePath: "/api" }),
      Error,
      "es pública",
    );
  } finally {
    await db.destroy();
  }
});

Deno.test("vivo: el filtro de filas de la entidad tambien filtra el aviso", async () => {
  const { db, casos } = await setup();
  const { avisos, parar } = escuchaAvisos();
  try {
    await casos.post(casos.pojo({ titulo: "oculto", visible: false }));
    assertEquals(avisos.length, 0, "una fila que la entidad no deja ver, no se avisa");
    await casos.post(casos.pojo({ titulo: "visible" }));
    assertEquals(avisos.length, 1, "una fila que la entidad deja ver, se avisa");
  } finally {
    parar();
    await db.destroy();
  }
});

Deno.test("vivo: la doc de la entidad enseña que avisa y a quien", async () => {
  const { db, casos } = await setup();
  try {
    const doc = casos.contractMd();
    assert(doc.includes("## Vivo"), "la doc tiene la sección del canal en vivo");
    assert(doc.includes("Avisa al escribir: `post` (lleva: `estado`)"), "la doc dice qué avisa y qué lleva");
    assert(doc.includes("Para recibirlo hay que poder hacer `get`"), "la doc dice quién puede recibirlo");
    assert(doc.includes("Le interesa a: `empresa`"), "la doc dice a quién le interesa");
  } finally {
    await db.destroy();
  }
});
