/**
 * El plugin `plugins`: la CARGA de un plugin por su manifiesto.
 *
 * - Un plugin PÚBLICO se carga con su `sha` (40 hex: el commit exacto) y su `url`; sin pin no se carga.
 * - El CONTENIDO tiene que coincidir con el `hash` que dice el manifiesto: si no, no se carga (400) y no queda
 *   registrado.
 * - Al cargarlo queda REGISTRADO: la app puede consultarlo y listarlo.
 *
 * Es lo que hace que una app pueda adoptar un plugin (público o privado) sin confiar en lo que le llega.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { hashDe, pluginsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";
import type { ResultadoCarga } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";
import { SECRET, call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** El contenido del plugin de prueba (lo que se verifica con el hash). */
const CONTENIDO = '{"nombre":"wompi","version":"1.0.0"}';

/** El SHA de ejemplo (40 hex). */
const SHA = "a".repeat(40);

/** API con el plugin `plugins` (el registro de los plugins adoptados). */
async function montarRegistro() {
  registry.secure(null);
  const db = sqliteDatabase();
  const plugins = createServer(pluginsServer, { db, cfg: { secreto: SECRET, apps: { "app-a": ["wompi"] } } });
  const router = createRouter([], { basePath: "/api", plugins: [plugins] });
  await router.seed();
  return { db, router, cerrar: async () => { registry.secure(null); await db.destroy(); } };
}

/** El manifiesto de un plugin público (con su hash ya calculado). */
function manifiestoPublico(hash: string) {
  return {
    nombre: "wompi",
    origen: "publico" as const,
    url: "https://cdn.jsdelivr.net/gh/Jeff-Aporta/wompi@main/plugin.json",
    sha: SHA,
    hash,
    contenido: CONTENIDO,
  };
}

Deno.test("plugins: un plugin público se carga con su SHA (40 hex) y queda registrado", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const carga = await call(router, "POST", "plugins/cargar", { body: manifiestoPublico(hash) });
    assertEquals(carga.status, 200, JSON.stringify(carga.data));
    const resultado = carga.data as ResultadoCarga;
    assertEquals(resultado.nombre, "wompi");
    assertEquals(resultado.registrado, true);
    assertEquals(resultado.hash, hash);
    assertEquals(resultado.sha, SHA);
    assertEquals(resultado.protegido, false, "lo público no está protegido");
    // queda registrado: se puede consultar y listar
    const consulta = await call(router, "GET", "plugins/consultar?nombre=wompi");
    assertEquals(consulta.status, 200);
    assertEquals((consulta.data as { hash: string }).hash, hash);
    const lista = await call(router, "GET", "plugins/listar");
    assertEquals(lista.status, 200);
    assertEquals((lista.data as unknown[]).length, 1, "hay un plugin adoptado");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: el contenido con el hash alterado se rechaza (y no queda registrado)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const alterado = { ...(manifiestoPublico(hash)), contenido: `${CONTENIDO} // alterado` };
    const carga = await call(router, "POST", "plugins/cargar", { body: alterado });
    assertEquals(carga.status, 400, "el contenido no coincide con el hash: no se carga");
    const lista = await call(router, "GET", "plugins/listar");
    assertEquals((lista.data as unknown[]).length, 0, "no queda registrado");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: un plugin público sin SHA (sin pin) se rechaza", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const manifiesto = manifiestoPublico(hash);
    const carga = await call(router, "POST", "plugins/cargar", { body: { ...manifiesto, sha: undefined } });
    assertEquals(carga.status, 400, "sin sha no hay pin: no se carga");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: la ruta del plugin no puede salir de su carpeta (path traversal)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    const carga = await call(router, "POST", "plugins/cargar", {
      body: { ...(manifiestoPublico(hash)), ruta: "../secreto/plugin.js" },
    });
    assertEquals(carga.status, 400, "una ruta que sale de la carpeta se rechaza");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: cargar dos veces el mismo plugin lo actualiza (no lo duplica)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const hash = await hashDe(CONTENIDO);
    await call(router, "POST", "plugins/cargar", { body: manifiestoPublico(hash) });
    const contenido2 = `${CONTENIDO} // v2`;
    const otro = await hashDe(contenido2);
    const segunda = await call(router, "POST", "plugins/cargar", {
      body: { ...(manifiestoPublico(hash)), hash: otro, contenido: contenido2 },
    });
    assertEquals(segunda.status, 200);
    const lista = await call(router, "GET", "plugins/listar");
    assertEquals((lista.data as unknown[]).length, 1, "sigue habiendo un solo plugin");
    assertEquals((lista.data as { hash: string }[])[0]?.hash, otro, "queda el manifiesto nuevo");
  } finally {
    await cerrar();
  }
});

Deno.test("plugins: un manifiesto que no encaja se rechaza con 400 (y dice por qué)", async () => {
  const { router, cerrar } = await montarRegistro();
  try {
    const carga = await call(router, "POST", "plugins/cargar", { body: { nombre: "wompi", origen: "publico", hash: "no-es-un-hash" } });
    assertEquals(carga.status, 400);
    assert((carga.data as { error: string }).error.length > 0, "el error dice qué está mal");
  } finally {
    await cerrar();
  }
});
