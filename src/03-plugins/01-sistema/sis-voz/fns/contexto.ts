/**
 * El PUENTE del plugin de voz con el server: las acciones del plugin armado (`configDe`, `configurar`, `sintetizar`,
 * `voces`), los handlers de sus rutas y la respuesta binaria. Aquí se habla con la base de datos, con el motor que
 * puso el consumidor y con el almacen que lo guarda.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { AppConfig } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { aConfig, fusionaVoz, nombreAudio } from "./logica.ts";
import type { CambiosVoz, FilaVoz, GuardadorVoz, GuardarVoz, MotorVoz, ResultadoSintesis, Sintetizar, VozApp, VozCatalogo, VozConfig } from "../schemas.ts";
import { CABECERA_ARCHIVO_URL, CABECERA_CONTENIDO, CABECERA_OPCIONES, CABECERA_PERFIL, CABECERA_VOZ, MIME_AUDIO_VOZ, VALOR_NOSNIFF, ZGuardarVoz, ZSintetizar } from "../schemas.ts";

/** La configuración validada del plugin (la que dio el consumidor). */
function cfgDe(plugin: ServerPlugin): VozConfig { return plugin.cfg as VozConfig; }

/** El motor de voz que puso el consumidor (o 503). */
export function motorDe(plugin: ServerPlugin): MotorVoz {
  const m = (plugin.services as { motor?: MotorVoz } | undefined)?.motor;
  if (!m) throw new HttpError(503, "El motor de voz no esta disponible");
  return m;
}

/** La voz de una app (la suya o la de por defecto). */
export async function configDe(plugin: ServerPlugin, iapp: string): Promise<VozApp> {
  const fila = await plugin.controllers["voz_app"]!.get({ iapp });
  return aConfig(fila as FilaVoz | undefined, cfgDe(plugin).porDefecto);
}

/** Guarda (o cambia) la voz de una app. */
export async function configurar(plugin: ServerPlugin, iapp: string, cambios: CambiosVoz): Promise<VozApp> {
  const previa = await configDe(plugin, iapp);
  const nueva = fusionaVoz(previa, cambios);
  const ctrl = plugin.controllers["voz_app"]!;
  const pojo = ctrl.pojo({
    iapp,
    motor: nueva.motor,
    voz: nueva.voz,
    perfil: nueva.perfil,
    idioma: nueva.idioma,
    tono: nueva.tono ?? null,
    activa: nueva.activa,
  });
  const existe = await ctrl.get({ iapp });
  if (existe) await ctrl.put(pojo);
  else await ctrl.post(pojo);
  return nueva;
}

/** Sintetiza el texto con la voz de la app. */
export async function sintetizar(plugin: ServerPlugin, entrada: unknown): Promise<ResultadoSintesis> {
  const d = validado<Sintetizar>(ZSintetizar, entrada);
  const voz = await configDe(plugin, d.iapp);
  if (!voz.activa) throw new HttpError(409, "La voz de esta app esta desactivada");

  const motor = motorDe(plugin);
  const tono = d.tono ?? voz.tono ?? undefined;
  const bytes = await motor.sintetizar({
    texto: d.texto,
    voz: voz.voz,
    perfil: voz.perfil,
    idioma: d.idioma ?? voz.idioma,
    ...(tono === undefined ? {} : { tono }),
  });

  const resultado: ResultadoSintesis = {
    bytes,
    mime: MIME_AUDIO_VOZ,
    duracionSeg: null,
    voz: voz.voz,
    perfil: voz.perfil,
  };

  const guardar = (plugin.services as { guardar?: GuardadorVoz } | undefined)?.guardar;
  const quiereGuardar = d.guardar ?? cfgDe(plugin).guardar;
  if (guardar && quiereGuardar) {
    const g = await guardar({
      bytes,
      mime: resultado.mime,
      nombre: nombreAudio(d.iapp),
      ...(d.origin === undefined ? {} : { origin: d.origin }),
      ...(d.idorigin === undefined ? {} : { idorigin: d.idorigin }),
    });
    if (g) {
      resultado.guardado = { clave: g.clave, ...(g.url === undefined ? {} : { url: g.url }) };
    }
  }
  return resultado;
}

/** Las voces que el motor tiene (para el panel de administracion). */
export async function voces(plugin: ServerPlugin): Promise<VozCatalogo[]> {
  const motor = motorDe(plugin);
  return (await motor.voces?.()) ?? [];
}

/** La ruta `GET voz/s/config`: la voz de la app (la suya o la de por defecto). */
export async function rutaConfig(plugin: ServerPlugin, i: ExtraRouteInput): Promise<AppConfig<VozApp>> {
  const iapp = i.query.get("iapp") ?? "";
  if (!iapp) throw new ValidationError("Falta iapp");
  return { iapp, config: await configDe(plugin, iapp) };
}

/** La ruta `POST voz/s/config`: cambia la voz de una app. */
export async function rutaGuardarConfig(plugin: ServerPlugin, i: ExtraRouteInput): Promise<AppConfig<VozApp>> {
  const d = validado<GuardarVoz>(ZGuardarVoz, i.body);
  const { iapp, ...cambios } = d;
  return { iapp, config: await configurar(plugin, iapp, cambios) };
}

/** La ruta `GET voz/s/voces`: las voces que el motor tiene. */
export async function rutaVoces(plugin: ServerPlugin): Promise<{ voces: VozCatalogo[] }> {
  return { voces: await voces(plugin) };
}

/** El audio como cuerpo de la respuesta: se copia a un buffer propio (el motor puede devolver uno compartido). */
function cuerpo(audio: Uint8Array): ArrayBuffer {
  const copia = new Uint8Array(audio.byteLength);
  copia.set(audio);
  return copia.buffer;
}

/** La ruta `POST voz/s/sintetizar`: el audio binario (con las cabeceras de la voz usada). */
export async function rutaSintetizar(plugin: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
  const a = await sintetizar(plugin, i.body);
  const headers = new Headers({
    [CABECERA_CONTENIDO]: a.mime,
    [CABECERA_VOZ]: a.voz,
    [CABECERA_PERFIL]: a.perfil,
    [CABECERA_OPCIONES]: VALOR_NOSNIFF,
  });
  if (a.guardado?.url) headers.set(CABECERA_ARCHIVO_URL, a.guardado.url);
  return new Response(cuerpo(a.bytes), { status: 200, headers });
}
