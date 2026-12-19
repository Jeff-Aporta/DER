/**
 * urls-identidad.test.ts — el DOMINIO 02-identidad (`identity`, `permisos`, `roles`) con la gramática de los
 * COMODINES (`@ # $ %`).
 *
 * El QUÉ:
 *   U1 las URLs RESUELTAS de los tres plugins son, plugin por plugin, las de la LÍNEA BASE (el refactor de los
 *      comodines NO cambia ninguna URL servida);
 *   U2 ningún `path` CRUDO de los tres plugins repite, A MANO, un prefijo que ya existe como comodín (el del plugin
 *      o el de una entidad): en este dominio no queda ni un prefijo literal.
 *
 * La foto de la LÍNEA BASE es `tests/plugins/urls-doradas.json` (volcada con el motor anterior); el motor de
 * comodines, `src/02-controllers/fns/alias.ts`; la gramática, en `agents/specs/foundation/50-plugins.md`.
 */
import { assertEquals } from "@std/assert";
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ambitoDe, resuelveEntity } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { identity } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { permisosPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";
import { DORADO, fotoCon, motorDe, textoDe } from "../../../agents/scripts/datos/volcar-urls.ts";

/** Los plugins del dominio 02-identidad. */
const PLUGINS: PluginDef[] = [identity, permisosPlugin, rolesPlugin];

/** Los `path` CRUDOS de un plugin (los irregulares, los de raíz y los de sus entidades). */
function pathsCrudos(def: PluginDef): { origen: string; path: string }[] {
  const salida: { origen: string; path: string }[] = [];
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) salida.push({ origen: `irregularPaths.${clave}`, path: ruta.path });
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) salida.push({ origen: `rootPaths.${clave}`, path: ruta.path });
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entidad.paths ?? {})) salida.push({ origen: `entities.${clave}.paths.${nombre}`, path: ruta.path });
    for (const [nombre, ep] of Object.entries(entidad.endpoints ?? {})) {
      if (ep.path === undefined) continue;
      salida.push({ origen: `entities.${clave}.endpoints.${nombre}`, path: ep.path });
    }
  }
  return salida;
}

/** ¿El texto empieza por el prefijo, en un límite de segmento? */
function empiezaPor(texto: string, prefijo: string): boolean {
  if (!texto.startsWith(prefijo)) return false;
  return texto.length === prefijo.length || texto[prefijo.length] === "/";
}

Deno.test("urls-identidad: las URLs resueltas de identity, permisos y roles son las de la línea base", async () => {
  const motor = await motorDe();
  const foto = await fotoCon(motor);
  const dorado = JSON.parse(await Deno.readTextFile(DORADO)) as Record<string, unknown>;
  const actual = JSON.parse(textoDe(foto)) as Record<string, unknown>;
  for (const def of PLUGINS) {
    assertEquals(actual[def.name], dorado[def.name], `las URLs resueltas de "${def.name}" han cambiado`);
  }
});

Deno.test("urls-identidad: ningún path del dominio repite a mano un prefijo que ya es comodín", () => {
  const hallazgos: string[] = [];
  for (const def of PLUGINS) {
    const ambito = ambitoDe(def);
    const prefijos = [ambito.plural, ambito.singular];
    for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
      const resuelta = resuelveEntity(entidad, ambito, `entities.${clave}`);
      if (resuelta.plural !== undefined) prefijos.push(resuelta.plural);
      if (resuelta.singular !== undefined) prefijos.push(resuelta.singular);
    }
    for (const ruta of pathsCrudos(def)) {
      if (/[@$%]/.test(ruta.path)) continue;
      for (const prefijo of prefijos) {
        if (!empiezaPor(ruta.path, prefijo)) continue;
        hallazgos.push(`${def.name} · ${ruta.origen} · "${ruta.path}" repite el prefijo "${prefijo}"`);
      }
    }
  }
  assertEquals(hallazgos, [], `prefijos literales en el dominio 02-identidad:\n${hallazgos.join("\n")}`);
});
