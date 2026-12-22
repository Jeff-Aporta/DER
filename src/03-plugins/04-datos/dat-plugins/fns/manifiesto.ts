/**
 * Catálogo (plugin `plugins`) — el MANIFIESTO: la forma de un plugin y las reglas que tiene que cumplir antes de
 * admitirse. Sin base de datos ni red: el server cablea y aquí se decide.
 *
 * - Lo PÚBLICO viene de un repo o de un CDN: necesita su `url` y su `sha` (40 hex: el commit exacto). Sin `sha` no
 *   hay pin: lo que se carga podría cambiar sin que nadie lo note.
 * - Lo PRIVADO lo expone una app: necesita su `url` o su `api`, y SIEMPRE queda protegido (hace falta el token de la
 *   app). Un plugin público también puede protegerse (el que lo declara, decide).
 * - La `ruta` (dentro de la carpeta del plugin) se valida con la regla del núcleo (`rutaSegura`): no puede ser
 *   absoluta ni llevar `..` (es el "path traversal" que el CDN ya bloquea).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { rutaSegura } from "@Jeff-Aporta/DER/src/00-common/rutas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { EntradaCarga, ManifiestoPlugin } from "../schemas.ts";
import { ZCargaPlugin } from "../schemas.ts";

/** Valida el cuerpo de la carga con el Zod del manifiesto (400 si no encaja). */
export function validaCarga(v: unknown): EntradaCarga {
  const r = ZCargaPlugin.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data as EntradaCarga;
}

/**
 * El manifiesto ya normalizado: las reglas del plugin aplicadas (lo que faltaba, se pone; lo que sobraba, se cae).
 *
 * @param {EntradaCarga} entrada El manifiesto tal como llegó.
 * @returns {ManifiestoPlugin} El manifiesto con todas sus piezas resueltas.
 */
export function normalizaManifiesto(entrada: EntradaCarga): ManifiestoPlugin {
  const url = entrada.url ?? null;
  const api = entrada.api ?? null;
  const sha = entrada.sha ?? null;
  const protegido = entrada.origen === "privado" || entrada.protegido === true;
  if (entrada.origen === "publico") {
    if (!url) throw new ValidationError("Un plugin público necesita su `url` (el repo o el CDN de donde sale)");
    if (!sha) throw new ValidationError("Un plugin público necesita su `sha` (40 hex: el commit exacto)");
  }
  if (entrada.origen === "privado" && !url && !api) {
    throw new ValidationError("Un plugin privado necesita su `url` o su `api` (dónde lo expone la app)");
  }
  if (url && !/^https?:\/\//i.test(url)) throw new ValidationError("La `url` del plugin debe ser http(s)");
  const ruta = entrada.ruta ?? null;
  if (ruta && !rutaSegura(ruta)) {
    throw new ValidationError(`La \`ruta\` del plugin no es segura («${ruta}»): no puede ser absoluta ni salir de la carpeta`);
  }
  return {
    nombre: entrada.nombre,
    origen: entrada.origen,
    url,
    api,
    sha,
    hash: entrada.hash,
    ruta: ruta ? rutaSegura(ruta) : null,
    apps: [...(entrada.apps ?? [])],
    expuesto: entrada.expuesto ?? (entrada.origen === "publico" && !protegido),
    protegido,
  };
}
