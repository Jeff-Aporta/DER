/**
 * Catálogo (plugin `plugins`) — la CARGA: verificar la integridad del contenido y registrar el plugin en la tabla.
 *
 * El orden es el que importa: primero las PERMISOS (fuera de aquí), después la INTEGRIDAD (el contenido tiene que
 * ser el que dice el manifiesto) y sólo entonces se REGISTRA. Un plugin con el hash cambiado no entra: se rechaza y
 * no queda registrado.
 *
 * La fila que se guarda es la del manifiesto (de dónde sale, su hash, su SHA, su ruta y las apps a las que se
 * concede): es lo que la app consulta después para saber qué plugins ha adoptado.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ControladorPlugins, FilaPlugin, IdentidadApp, ManifiestoPlugin, PluginRegistrado, ResultadoCarga } from "../schemas.ts";
import { coincideHash } from "./integridad.ts";

/** La fila plana de un plugin registrado, tal como se guarda (las apps van como texto JSON). */
function filaDe(m: ManifiestoPlugin, ahora: string): FilaPlugin {
  return {
    nombre: m.nombre,
    origen: m.origen,
    hash: m.hash,
    sha: m.sha,
    ruta: m.ruta,
    apps: JSON.stringify(m.apps),
    expuesto: m.expuesto,
    protegido: m.protegido,
    fhmod: ahora,
  };
}

/** La fila del plugin registrado, como el plugin la ve (las apps vuelven a ser una lista). */
export function comoPlugin(f: FilaPlugin): PluginRegistrado {
  let apps: string[] = [];
  try {
    const crudo = JSON.parse(String(f["apps"] ?? "[]")) as unknown;
    if (Array.isArray(crudo)) apps = crudo.filter((a): a is string => typeof a === "string");
  } catch {
    apps = [];
  }
  return {
    nombre: String(f["nombre"] ?? ""),
    origen: String(f["origen"] ?? "publico") === "privado" ? "privado" : "publico",
    hash: String(f["hash"] ?? ""),
    sha: f["sha"] === null || f["sha"] === undefined ? null : String(f["sha"]),
    ruta: f["ruta"] === null || f["ruta"] === undefined ? null : String(f["ruta"]),
    apps,
    expuesto: f["expuesto"] === true || f["expuesto"] === 1 || f["expuesto"] === "1",
    protegido: f["protegido"] === true || f["protegido"] === 1 || f["protegido"] === "1",
    fhcre: f["fhcre"] === null || f["fhcre"] === undefined ? null : String(f["fhcre"]),
    fhmod: f["fhmod"] === null || f["fhmod"] === undefined ? null : String(f["fhmod"]),
  };
}

/**
 * Carga un plugin: verifica el hash de su contenido y lo registra.
 *
 * @param {ControladorPlugins} controlador La tabla de los plugins registrados.
 * @param {ManifiestoPlugin} manifiesto El manifiesto ya normalizado.
 * @param {IdentidadApp | null} identidad La app que lo carga (o `null`).
 * @param {string} contenido El contenido del plugin (el que se verifica).
 * @param {string} ahora La fecha de ahora (ISO).
 * @returns {Promise<ResultadoCarga>} Lo que se admite y quién lo pidió.
 */
export async function cargaPlugin(
  controlador: ControladorPlugins,
  manifiesto: ManifiestoPlugin,
  identidad: IdentidadApp | null,
  contenido: string,
  ahora: string,
): Promise<ResultadoCarga> {
  if (!await coincideHash(contenido, manifiesto.hash)) {
    throw new HttpError(400, `El contenido del plugin «${manifiesto.nombre}» no coincide con su hash: no se carga`);
  }
  const datos = filaDe(manifiesto, ahora);
  const previa = await controlador.get({ nombre: manifiesto.nombre });
  if (previa) await controlador.put({ ...previa, ...datos, fhcre: previa["fhcre"] ?? ahora });
  else await controlador.post({ ...datos, fhcre: ahora });
  return {
    nombre: manifiesto.nombre,
    origen: manifiesto.origen,
    hash: manifiesto.hash,
    sha: manifiesto.sha,
    ruta: manifiesto.ruta,
    app: identidad?.app ?? null,
    expuesto: manifiesto.expuesto,
    protegido: manifiesto.protegido,
    registrado: true,
  };
}

/** El plugin registrado con ese nombre (o `null`). */
export async function pluginRegistrado(controlador: ControladorPlugins, nombre: string): Promise<PluginRegistrado | null> {
  const fila = await controlador.get({ nombre });
  return fila ? comoPlugin(fila) : null;
}

/** Los plugins registrados (con el filtro por origen, si lo hay). */
export async function pluginsRegistrados(controlador: ControladorPlugins, origen?: string): Promise<PluginRegistrado[]> {
  const consulta = origen ? { where: { origen }, pageSize: 500 } : { pageSize: 500 };
  const filas = await controlador.query(consulta);
  return filas.map(comoPlugin);
}
