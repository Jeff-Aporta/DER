/**
 * Archivos (plugin `dat-files`): carpetas y archivos con las pk en BASE 36 (la bandera `b36`).
 *
 * - Las pk `icarpeta` e `iarchivo` son texto: las genera el motor (contador por entidad) y se guardan en base 36.
 * - Las FKs (`dat_archivos.icarpeta`, `dat_carpetas.ipadre`) son texto y apuntan a esas pk.
 * - El id de la URL ES la clave de la fila: no se convierte a número (el texto base 36 no ordena como número).
 */
import { assertEquals } from "@std/assert";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { StorageFiles } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { filesServer } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";
import { SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Almacén en memoria (en una API real lo implementa el consumidor). */
function storageMemory(): StorageFiles {
  const objects = new Map<string, { bytes: Uint8Array; mime: string }>();
  return {
    subir(key, bytes, meta) {
      objects.set(key, { bytes, mime: meta.mime });
      return Promise.resolve();
    },
    bajar(key) {
      const o = objects.get(key);
      return Promise.resolve(o ? { cuerpo: o.bytes as unknown as BodyInit, mime: o.mime, bytes: o.bytes.length } : null);
    },
    borrar(key) {
      objects.delete(key);
      return Promise.resolve();
    },
  };
}

/** API con el plugin de archivos. */
async function mount() {
  registry.secure(null);
  const db = sqliteDatabase();
  const files = createServer(filesServer, { db, cfg: { secret: SECRET }, services: { almacen: storageMemory() } });
  const router = createRouter([], { basePath: "/api", plugins: [files] });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, archivos: files, cerrar: close };
}

Deno.test("archivos: las pk son texto en base 36 y las genera el motor", async () => {
  const { archivos: files, cerrar: close } = await mount();
  try {
    const folders = files.controllers["carpetas"]!;
    const c1 = await folders.post(folders.pojo({ nombre: "padre", ruta: "/padre" }));
    const c2 = await folders.post(folders.pojo({ nombre: "hijo", ruta: "/padre/hijo", ipadre: c1.icarpeta }));
    assertEquals([c1.icarpeta, c2.icarpeta], ["1", "2"], "el id es el contador en base 36");
    assertEquals(c2.ipadre, "1", "la FK al padre es texto");
    const arch = files.controllers["archivos"]!;
    const a1 = await arch.post(arch.pojo({ nombre: "a.txt", clave: "k1", mime: "text/plain", bytes: 3, icarpeta: c1.icarpeta }));
    assertEquals(a1.iarchivo, "1");
    assertEquals(a1.icarpeta, "1");
  } finally {
    await close();
  }
});

Deno.test("archivos: subir, mover y árbol con los ids en base 36", async () => {
  const { router, archivos: files, cerrar: close } = await mount();
  try {
    const folders = files.controllers["carpetas"]!;
    await folders.post(folders.pojo({ nombre: "padre", ruta: "/padre" }));
    await folders.post(folders.pojo({ nombre: "hijo", ruta: "/hijo" }));
    const upload = await router.fetch(new Request("http://t/api/archivos/s/subir?nombre=a.txt&icarpeta=1", {
      method: "POST",
      headers: { "content-type": "application/octet-stream", "x-archivo-mime": "text/plain" },
      body: new Uint8Array([1, 2, 3]),
    }));
    assertEquals(upload.status, 200);
    const row = await upload.json() as { iarchivo: string; nombre: string };
    assertEquals([row.iarchivo, row.nombre], ["1", "a.txt"], "la pk vuelve en base 36");
    // el árbol por el id de la carpeta (en base 36) y el CRUD por el id del archivo
    const tree = await router.fetch(new Request("http://t/api/archivos/s/arbol?icarpeta=1"));
    assertEquals(tree.status, 200);
    const treeBody = await tree.json() as { carpeta: { icarpeta: string } | null; archivos: { iarchivo: string }[] };
    assertEquals(treeBody.carpeta?.icarpeta, "1");
    assertEquals(treeBody.archivos.map((a) => a.iarchivo), ["1"]);
    const crud = await router.fetch(new Request("http://t/api/archivo/1"));
    assertEquals(crud.status, 200, "el CRUD genérico usa el id en base 36 como clave");
    assertEquals(((await crud.json()) as { iarchivo: string }).iarchivo, "1");
    const move = await router.fetch(new Request("http://t/api/archivo/1/mover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ icarpeta: "2" }),
    }));
    assertEquals(move.status, 200);
    const despues = await router.fetch(new Request("http://t/api/archivos/s/arbol?icarpeta=2"));
    const body = await despues.json() as { archivos: { iarchivo: string }[] };
    assertEquals(body.archivos.map((a) => a.iarchivo), ["1"], "el archivo se movió a la carpeta 2");
  } finally {
    await close();
  }
});

Deno.test("archivos: un id que no es base 36 no encuentra la fila", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const crud = await router.fetch(new Request("http://t/api/archivo/9"));
    assertEquals(crud.status, 404);
  } finally {
    await close();
  }
});
