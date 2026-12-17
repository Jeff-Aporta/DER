/**
 * vendor-controllers.test.ts — el gate del front ante el vendor: el detector de DER pineado no debe encontrar nada
 * (ni una copia de DER en `vendor/`, ni un cliente vendorizado, ni un import directo de DER o de su CDN, ni un
 * `*.schemas.ts` que repita una entidad del contrato) y el front no debe consumir el vendor del lab: los controllers
 * llegan por HTTP desde `GET public-controllers`.
 */
import { assert, assertEquals } from "@std/assert";
import { detectar } from "../scripts/detector.ts";

const raiz = new URL("..", import.meta.url);

/** El mapping del vendor del lab (armado por partes: esta prueba no puede containlo entero). */
const VENDOR = "@megaretail" + "/vendor";

/** El import directo de DER (armado por partes, por lo mismo). */
const DER = "@Jeff-Aporta" + "/DER";

/** Los ficheros del front que se revisan (el código y la configuración). */
async function ficheros(): Promise<{ ruta: string; texto: string }[]> {
  const out: { ruta: string; texto: string }[] = [];
  const ignorar = new Set(["dist", ".git", "node_modules"]);
  const recursivo = async (dir: URL, rel = ""): Promise<void> => {
    for await (const e of Deno.readDir(dir)) {
      if (ignorar.has(e.name)) continue;
      const ruta = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory) {
        await recursivo(new URL(`${e.name}/`, dir), ruta);
        continue;
      }
      if (/\.(ts|tsx|js|mjs|html|json)$/.test(e.name)) {
        out.push({ ruta, texto: await Deno.readTextFile(new URL(e.name, dir)) });
      }
    }
  };
  await recursivo(raiz);
  return out;
}

Deno.test("detector de DER pineado: el front está limpio (0 hallazgos)", async () => {
  // "." = la raíz del front: el detector corre con ese cwd (una ruta absoluta de Windows no le sirve al detector remoto)
  const codigo = await detectar(".");
  assertEquals(codigo, 0, "el detector de controllers vendorizados encontró algo en el front");
});

Deno.test("sin vendor: ni el mapping del vendor del lab ni imports de DER en el front", async () => {
  for (const { ruta, texto } of await ficheros()) {
    // los needles se arman por partes para que esta misma prueba no se detecte a sí misma
    assert(!texto.includes(`${VENDOR}`), `${ruta}: todavía usa el vendor del lab`);
    // el config del detector sí mapea DER: es la dependencia del detector pineado, no del front
    if (ruta === "deno.detector.json") continue;
    assert(!texto.includes(`${DER}`), `${ruta}: todavía importa DER`);
  }
});

Deno.test("sin import map en el HTML: los controllers llegan por HTTP del API", async () => {
  const html = await Deno.readTextFile(new URL("index.html", raiz));
  assert(!html.includes("importmap"), "el front ya no necesita un import map (el núcleo llega por HTTP)");
  assert(html.includes("/dist/app.js"), "el front se sirve con su bundle");
});
