/**
 * idioma-actualizar-doradas.mjs — regenera la foto dorada de las URLs (`tests/plugins/nucleo/urls/urls-doradas.json`)
 * DESPUÉS de un renombrado de claves de acción, y PROBÁ que ninguna URL servida cambió (solo la clave).
 *
 * La foto dorada guarda, por plugin, cada ruta con su clave (`irregularPaths.<accion>`, `entities.<e>.paths.<accion>`)
 * y su URL resuelta. Cuando la migración de idioma renombra una clave de acción, la foto queda desfasada aunque las
 * URLs sean idénticas: este script regenera la foto y, antes de escribirla, compara el conjunto de VALORES de la foto
 * vieja con el de la nueva. Si un valor cambia (una URL de verdad), NO escribe y sale con error.
 *
 *   node agents/scripts/idioma-actualizar-doradas.mjs            → regenera (si los valores no cambian)
 *   node agents/scripts/idioma-actualizar-doradas.mjs --verificar → solo compara (no escribe)
 */
import { DORADO, fotoCon, motorDe, textoDe } from "../../tools/dump-urls.ts";

/** El conjunto de URLs de una foto (sin claves): el contrato que no puede cambiar. */
function valores(foto) {
  const salida = {};
  for (const [plugin, datos] of Object.entries(foto)) {
    const rutas = datos?.rutas ?? {};
    salida[plugin] = Object.values(rutas).slice().sort();
  }
  return salida;
}

/** Las diferencias de valores entre dos fotos (lo que NO puede pasar). */
function diferencias(antes, ahora) {
  const salida = [];
  const plugins = new Set([...Object.keys(antes), ...Object.keys(ahora)]);
  for (const plugin of plugins) {
    const a = antes[plugin] ?? [];
    const b = ahora[plugin] ?? [];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    const quitados = a.filter((v) => !b.includes(v));
    const anadidos = b.filter((v) => !a.includes(v));
    salida.push(`  ${plugin}: quitan ${JSON.stringify(quitados)} · anaden ${JSON.stringify(anadidos)}`);
  }
  return salida;
}

const motor = await motorDe();
const foto = await fotoCon(motor);
const nueva = textoDe(foto);

const antes = JSON.parse(await Deno.readTextFile(DORADO));
const difs = diferencias(valores(antes), valores(foto));
if (difs.length > 0) {
  console.error(`[doradas] las URLs CAMBIARON (${difs.length} plugins):\n${difs.join("\n")}`);
  Deno.exit(1);
}
console.log(`[doradas] los valores (las URLs) son los mismos en los ${Object.keys(foto).length} plugins: solo cambian las claves`);

if (Deno.args.includes("--verificar")) {
  console.log("[doradas] solo verificación: no se escribe");
} else {
  await Deno.writeTextFile(DORADO, nueva);
  console.log(`[doradas] escrito ${DORADO.pathname}`);
}
