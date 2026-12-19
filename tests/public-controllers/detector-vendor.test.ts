/** Pruebas del detector de controllers vendorizados en un front (cada regla falla con su caso y un front limpio pasa). */
import { assertEquals } from "@std/assert";
import { detectarVendor } from "@Jeff-Aporta/DER/agents/scripts/codemods/detectar-vendor-controllers.ts";

Deno.test("detectar-vendor-controllers: cada regla salta y un front limpio pasa", async () => {
  const dir = await Deno.makeTempDir();
  try {
    await Deno.mkdir(`${dir}/vendor/der`, { recursive: true });
    await Deno.mkdir(`${dir}/src`, { recursive: true });
    await Deno.writeTextFile(`${dir}/vendor/der/client.js`, "export {}");
    await Deno.writeTextFile(`${dir}/vendor/cliente.js`, "export const c = createClient({});");
    await Deno.writeTextFile(`${dir}/src/app.ts`, 'import { x } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";');
    await Deno.writeTextFile(`${dir}/src/tks.schemas.ts`, 'export const T = { plural: "pc_cosas" };');
    await Deno.writeTextFile(`${dir}/src/limpio.ts`, 'import { crear } from "./api.ts";');
    await Deno.writeTextFile(`${dir}/contrato.json`, JSON.stringify({ entidades: [{ singular: "pc_cosa", plural: "pc_cosas" }] }));
    const h = await detectarVendor(dir, `${dir}/contrato.json`);
    assertEquals(h.map((x) => `${x.tipo} ${x.archivo}`).sort(), [
      "import-der src/app.ts",
      "schemas-duplicados src/tks.schemas.ts",
      "vendor-cliente vendor/cliente.js",
      "vendor-der vendor/der/client.js",
    ]);
    await Deno.remove(`${dir}/vendor`, { recursive: true });
    await Deno.remove(`${dir}/src/app.ts`);
    await Deno.remove(`${dir}/src/tks.schemas.ts`);
    assertEquals(await detectarVendor(dir, `${dir}/contrato.json`), []);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
