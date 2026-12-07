/**
 * Guardián: ningún fuente de DER empieza con BOM UTF-8. Con BOM, el lockfile de un consumidor que pinea DER por CDN
 * guarda un hash distinto del que verifica después (fallo «Integrity check failed» al subir el pin).
 */
import { assertEquals } from "@std/assert";

const RAIZ = new URL("../../", import.meta.url);

/** Los archivos .ts/.js/.json/.md bajo una carpeta (recursivo). */
async function fuentes(dir: URL): Promise<URL[]> {
  const out: URL[] = [];
  for await (const e of Deno.readDir(dir)) {
    const u = new URL(e.name + (e.isDirectory ? "/" : ""), dir);
    if (e.isDirectory && e.name !== "node_modules" && !e.name.startsWith(".")) out.push(...await fuentes(u));
    else if (e.isFile && /\.(ts|js|json|md)$/.test(e.name)) out.push(u);
  }
  return out;
}

Deno.test("fuentes: ningún archivo de src/, tools/ ni agents/ empieza con BOM", async () => {
  const conBom: string[] = [];
  for (const raiz of ["src/", "tools/", "agents/"]) {
    for (const u of await fuentes(new URL(raiz, RAIZ))) {
      const bytes = await Deno.readFile(u);
      if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) conBom.push(decodeURIComponent(u.href.slice(RAIZ.href.length)));
    }
  }
  assertEquals(conBom, []);
});
