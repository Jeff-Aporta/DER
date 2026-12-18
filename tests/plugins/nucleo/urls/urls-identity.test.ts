/**
 * urls-identidad.test.ts — el DOMINIO 02-identity (`identity`, `permisos`, `roles`) con la gramática de los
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
import { scopeOf, resolvesEntity } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { identity } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { permissionsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/index.ts";
import { DORADO, fotoCon, motorOf, textOf } from "../../../../tools/dump-urls.ts";

/** Los plugins del dominio 02-identity. */
const PLUGINS: PluginDef[] = [identity, permissionsPlugin, rolesPlugin];

/** Los `path` CRUDOS de un plugin (los irregulares, los de raíz y los de sus entidades). */
function pathsCrudos(def: PluginDef): { origen: string; path: string }[] {
  const salida: { origen: string; path: string }[] = [];
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) salida.push({ origen: `irregularPaths.${clave}`, path: ruta.path });
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) salida.push({ origen: `rootPaths.${clave}`, path: ruta.path });
  for (const [clave, entity] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entity.paths ?? {})) salida.push({ origen: `entities.${clave}.paths.${nombre}`, path: ruta.path });
    for (const [nombre, ep] of Object.entries(entity.endpoints ?? {})) {
      if (ep.path === undefined) continue;
      salida.push({ origen: `entities.${clave}.endpoints.${nombre}`, path: ep.path });
    }
  }
  return salida;
}

/** ¿El texto empieza por el prefijo, en un límite de segmento? */
function empiezaPor(text: string, prefix: string): boolean {
  if (!text.startsWith(prefix)) return false;
  return text.length === prefix.length || text[prefix.length] === "/";
}

Deno.test("urls-identidad: las URLs resueltas de identity, permisos y roles son las de la línea base", async () => {
  const motor = await motorOf();
  const foto = await fotoCon(motor);
  const dorado = JSON.parse(await Deno.readTextFile(DORADO)) as Record<string, unknown>;
  const actual = JSON.parse(textOf(foto)) as Record<string, unknown>;
  for (const def of PLUGINS) {
    assertEquals(actual[def.name], dorado[def.name], `las URLs resueltas de "${def.name}" han cambiado`);
  }
});

Deno.test("urls-identidad: ningún path del dominio repite a mano un prefijo que ya es comodín", () => {
  const findings: string[] = [];
  for (const def of PLUGINS) {
    const scope = scopeOf(def);
    const prefixes = [scope.plural, scope.singular];
    for (const [key, entity] of Object.entries(def.entities ?? {})) {
      const resolved = resolvesEntity(entity, scope, `entities.${key}`);
      if (resolved.plural !== undefined) prefixes.push(resolved.plural);
      if (resolved.singular !== undefined) prefixes.push(resolved.singular);
    }
    for (const route of pathsCrudos(def)) {
      if (/[@$%]/.test(route.path)) continue;
      for (const prefix of prefixes) {
        if (!empiezaPor(route.path, prefix)) continue;
        findings.push(`${def.name} · ${route.origen} · "${route.path}" repite el prefijo "${prefix}"`);
      }
    }
  }
  assertEquals(findings, [], `prefijos literales en el dominio 02-identity:\n${findings.join("\n")}`);
});
