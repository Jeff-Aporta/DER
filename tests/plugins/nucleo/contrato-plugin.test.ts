/**
 * contrato-plugin.test.ts — el contrato de un plugin de DER (lo que un consumidor puede exigir).
 *
 * El QUÉ:
 *   C1 todo plugin de `src/03-plugins/` tiene los tres ficheros de la forma (`schemas.ts`, `index.ts`,
 *      `server.ts`): un solo sitio donde vive la logica;
 *   C2 todo plugin se exporta en el barrel del servidor (`src/03-plugins/index.ts`);
 *   C3 lo que se exporta en el barrel de cliente tambien esta en el de servidor (el cliente es un
 *      subconjunto: el server es el que puede dejarlo fuera);
 *   C4 la propuesta de sistemas recurrentes (`docs/010-General/040-Propuesta-Plugins-Transversales.md`)
 *      nombra TODOS los plugins que DER ya tiene: una propuesta que se olvida de lo que existe
 *      propone lo que ya esta.
 */
import { assert, assertEquals } from "@std/assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("../../../", import.meta.url)).replace(/[\\/]$/, "");
const PLUGINS = join(RAIZ, "src", "03-plugins");
const PROPUESTA = join(RAIZ, "docs", "010-General", "040-Propuesta-Plugins-Transversales.md");

/** Las carpetas que son plugins: `<categoría numerada>/<plugin>` (no el barrel ni los ayudantes compartidos). */
const carpetas = (): string[] =>
  readdirSync(PLUGINS, { withFileTypes: true })
    .filter((c) => c.isDirectory() && c.name !== "common")
    .flatMap((c) => readdirSync(join(PLUGINS, c.name), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `${c.name}/${e.name}`))
    .sort();

/** El nombre del plugin (sin la categoría). */
const nombre = (carpeta: string): string => carpeta.split("/").pop() ?? carpeta;

/** Los plugins que exporta un barrel. */
const exportados = (barrel: string): string[] => {
  const texto = readFileSync(join(PLUGINS, barrel), "utf8");
  return [...new Set([...texto.matchAll(/03-plugins\/(?:\d{2}-[a-z-]+\/)?([a-z0-9-]+)\//g)].map((m) => m[1]!))];
};

Deno.test("C1 todo plugin tiene los tres ficheros de la forma", () => {
  for (const p of carpetas()) {
    for (const f of ["schemas.ts", "index.ts", "server.ts"]) {
      assert(existsSync(join(PLUGINS, p, f)), `${p}: falta ${f}`);
    }
  }
});

Deno.test("C2 todo plugin se exporta en el barrel del servidor", () => {
  const servidor = exportados("index.ts");
  const faltan = carpetas().map(nombre).filter((p) => !servidor.includes(p));
  assertEquals(faltan, [], `plugins sin exportar en src/03-plugins/index.ts: ${faltan.join(", ")}`);
});

Deno.test("C3 lo que exporta el barrel de cliente esta tambien en el de servidor", () => {
  const servidor = exportados("index.ts");
  const cliente = exportados("client.ts");
  const fuera = cliente.filter((p) => !servidor.includes(p));
  assertEquals(fuera, [], `el cliente exporta plugins que el servidor no: ${fuera.join(", ")}`);
});

Deno.test("C4 la propuesta nombra todos los plugins que DER ya tiene", () => {
  assert(existsSync(PROPUESTA), "falta la propuesta de plugins transversales");
  const texto = readFileSync(PROPUESTA, "utf8");
  const faltan = carpetas().map(nombre).filter((p) => !texto.includes(p));
  assertEquals(faltan, [], `la propuesta no nombra estos plugins que ya existen: ${faltan.join(", ")}`);
});
