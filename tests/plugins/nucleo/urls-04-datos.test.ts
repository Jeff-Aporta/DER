/**
 * urls-04-datos.test.ts — el DOMINIO DE DATOS (`src/03-plugins/04-datos/`) no cambia ninguna URL con el refactor de
 * los COMODINES, y sus `path` no repiten a mano un prefijo que ya existe como comodín.
 *
 * La foto dorada (`urls-doradas.json`) es la de la LÍNEA BASE; aquí se compara plugin a plugin (sólo los del dominio).
 * El detector `alias-comodines` (el mismo que BLOQUEA el gate) se pasa en modo aviso para este dominio: 0 hallazgos.
 */
import { assertEquals } from "@std/assert";
import { detectar } from "../../../agents/scripts/auditoria/detector-alias-comodines.ts";
import { cargarPlugins, escanearRepo } from "../../../agents/scripts/auditoria/lib.ts";
import { DORADO, fotoCon, motorDe, textoDe } from "../../../agents/scripts/datos/volcar-urls.ts";

/** Los plugins del dominio de datos (por nombre de plugin). */
const DOMINIO = ["archivos", "cdn", "cuturl", "embeddings", "plugins", "rag"];

/** La foto de las URLs (la que devuelve `fotoCon`). */
type Foto = Awaited<ReturnType<typeof fotoCon>>;

/** La carpeta del dominio (para filtrar los hallazgos del detector). */
const CARPETA = "src/03-plugins/04-datos/";

/** Sólo los plugins del dominio. */
function soloDominio(foto: Foto): Foto {
  return Object.fromEntries(Object.entries(foto).filter(([nombre]) => DOMINIO.includes(nombre)));
}

Deno.test("urls 04-datos: las rutas resueltas de los plugins de datos son las de la línea base", async () => {
  const motor = await motorDe();
  const foto = await fotoCon(motor);
  const dorado = JSON.parse(await Deno.readTextFile(DORADO)) as Foto;
  assertEquals(textoDe(soloDominio(foto)), textoDe(soloDominio(dorado)), "las URLs resueltas de algún plugin de datos han cambiado");
});

Deno.test("urls 04-datos: el detector de comodines no encuentra nada en el dominio", async () => {
  const base = escanearRepo(new URL("../../../", import.meta.url).pathname.replace(/\/$/, ""), ["src"]);
  const ctx = { raiz: base.raiz, cargados: await cargarPlugins(base) };
  const r = detectar(ctx);
  const lista = r.hallazgos.filter((h) => h.fichero.startsWith(CARPETA)).map((h) => `${h.fichero}:${h.linea} · ${h.mensaje}`);
  assertEquals(lista, [], `prefijos que se pueden compactar con un comodín en 04-datos:\n${lista.join("\n")}`);
});
