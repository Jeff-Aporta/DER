/**
 * urls-04-data.test.ts — el DOMINIO DE DATOS (`src/03-plugins/04-data/`) no cambia ninguna URL con el refactor de
 * los COMODINES, y sus `path` no repiten a mano un prefijo que ya existe como comodín.
 *
 * La foto dorada (`urls-doradas.json`) es la de la LÍNEA BASE; aquí se compara plugin a plugin (sólo los del dominio).
 * El detector `alias-comodines` (el mismo que BLOQUEA el gate) se pasa en modo aviso para este dominio: 0 hallazgos.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../../../tools/audit-der/detectors/detector-alias-wildcards.mjs";
import { loadPlugins, escanearRepo } from "../../../../tools/audit-der/lib.mjs";
import { DORADO, fotoCon, motorOf, textOf } from "../../../../tools/dump-urls.ts";

/** Los plugins del dominio de datos (por nombre de plugin). */
const DOMAIN = ["archivos", "cdn", "cuturl", "embeddings", "rag"];

/** La foto de las URLs (la que devuelve `fotoCon`). */
type Foto = Awaited<ReturnType<typeof fotoCon>>;

/** La carpeta del dominio (para filtrar los hallazgos del detector). */
const FOLDER = "src/03-plugins/04-data/";

/** Sólo los plugins del dominio. */
function onlyDomain(foto: Foto): Foto {
  return Object.fromEntries(Object.entries(foto).filter(([name]) => DOMAIN.includes(name)));
}

Deno.test("urls 04-data: las rutas resueltas de los plugins de datos son las de la línea base", async () => {
  const motor = await motorOf();
  const foto = await fotoCon(motor);
  const dorado = JSON.parse(await Deno.readTextFile(DORADO)) as Foto;
  assertEquals(textOf(onlyDomain(foto)), textOf(onlyDomain(dorado)), "las URLs resueltas de algún plugin de datos han cambiado");
});

Deno.test("urls 04-data: el detector de comodines no encuentra nada en el dominio", async () => {
  const base = escanearRepo(new URL("../../../..", import.meta.url).pathname.replace(/\/$/, ""), ["src"]);
  const ctx = { raiz: base.raiz, cargados: await loadPlugins(base) };
  const r = detectar(ctx);
  const list = r.hallazgos.filter((h) => h.fichero.startsWith(FOLDER)).map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
  assertEquals(list, [], `prefijos que se pueden compactar con un comodín en 04-data:\n${list.join("\n")}`);
});
