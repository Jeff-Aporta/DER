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
import { aConfig, mergeVoice, audioName } from "./logic.ts";
import type { ChangesVoice, RowVoice, KeeperVoice, SaveVoice, MotorVoice, ResultSynthesis, Synthesize, VoiceApp, VoiceCatalog, VoiceConfig } from "../schemas.ts";
import { HEADER_FILE_URL, HEADER_CONTENT, HEADER_OPTIONS, HEADER_PROFILE, HEADER_VOICE, MIME_AUDIO_VOICE, VALUE_NOSNIFF, ZSaveVoice, ZSynthesize } from "../schemas.ts";

/** La configuración validada del plugin (la que dio el consumidor). */
function cfgOf(plugin: ServerPlugin): VoiceConfig { return plugin.cfg as VoiceConfig; }

/** El motor de voz que puso el consumidor (o 503). */
export function motorOf(plugin: ServerPlugin): MotorVoice {
  const m = (plugin.services as { motor?: MotorVoice } | undefined)?.motor;
  if (!m) throw new HttpError(503, "El motor de voz no esta disponible");
  return m;
}
/** @deprecated Renombrado a `motorOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const motorDe = motorOf;


/** La voz de una app (la suya o la de por defecto). */
export async function configDe(plugin: ServerPlugin, iapp: string): Promise<VoiceApp> {
  const row = await plugin.controllers["voz_app"]!.get({ iapp });
  return aConfig(row as RowVoice | undefined, cfgOf(plugin).porDefecto);
}

/** Guarda (o cambia) la voz de una app. */
export async function configure(plugin: ServerPlugin, iapp: string, changes: ChangesVoice): Promise<VoiceApp> {
  const previa = await configDe(plugin, iapp);
  const nueva = mergeVoice(previa, changes);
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
  const exists = await ctrl.get({ iapp });
  if (exists) await ctrl.put(pojo);
  else await ctrl.post(pojo);
  return nueva;
}
/** @deprecated Renombrado a `configure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const configurar = configure;


/** Sintetiza el texto con la voz de la app. */
export async function synthesize(plugin: ServerPlugin, input: unknown): Promise<ResultSynthesis> {
  const d = validado<Synthesize>(ZSynthesize, input);
  const voice = await configDe(plugin, d.iapp);
  if (!voice.activa) throw new HttpError(409, "La voz de esta app esta desactivada");

  const motor = motorOf(plugin);
  const tono = d.tono ?? voice.tono ?? undefined;
  const bytes = await motor.sintetizar({
    texto: d.texto,
    voz: voice.voz,
    perfil: voice.perfil,
    idioma: d.idioma ?? voice.idioma,
    ...(tono === undefined ? {} : { tono }),
  });

  const result: ResultSynthesis = {
    bytes,
    mime: MIME_AUDIO_VOICE,
    duracionSeg: null,
    voz: voice.voz,
    perfil: voice.perfil,
  };

  const save = (plugin.services as { guardar?: KeeperVoice } | undefined)?.guardar;
  const quiereSave = d.guardar ?? cfgOf(plugin).guardar;
  if (save && quiereSave) {
    const g = await save({
      bytes,
      mime: result.mime,
      nombre: audioName(d.iapp),
      ...(d.origin === undefined ? {} : { origin: d.origin }),
      ...(d.idorigin === undefined ? {} : { idorigin: d.idorigin }),
    });
    if (g) {
      result.guardado = { clave: g.clave, ...(g.url === undefined ? {} : { url: g.url }) };
    }
  }
  return result;
}
/** @deprecated Renombrado a `synthesize` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sintetizar = synthesize;


/** Las voces que el motor tiene (para el panel de administracion). */
export async function voices(plugin: ServerPlugin): Promise<VoiceCatalog[]> {
  const motor = motorOf(plugin);
  return (await motor.voces?.()) ?? [];
}
/** @deprecated Renombrado a `voices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const voces = voices;


/** La ruta `GET voz/s/config`: la voz de la app (la suya o la de por defecto). */
export async function routeConfig(plugin: ServerPlugin, i: ExtraRouteInput): Promise<AppConfig<VoiceApp>> {
  const iapp = i.query.get("iapp") ?? "";
  if (!iapp) throw new ValidationError("Falta iapp");
  return { iapp, config: await configDe(plugin, iapp) };
}
/** @deprecated Renombrado a `routeConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaConfig = routeConfig;


/** La ruta `POST voz/s/config`: cambia la voz de una app. */
export async function routeSaveConfig(plugin: ServerPlugin, i: ExtraRouteInput): Promise<AppConfig<VoiceApp>> {
  const d = validado<SaveVoice>(ZSaveVoice, i.body);
  const { iapp, ...changes } = d;
  return { iapp, config: await configure(plugin, iapp, changes) };
}
/** @deprecated Renombrado a `routeSaveConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaGuardarConfig = routeSaveConfig;


/** La ruta `GET voz/s/voces`: las voces que el motor tiene. */
export async function routeVoices(plugin: ServerPlugin): Promise<{ voces: VoiceCatalog[] }> {
  return { voces: await voices(plugin) };
}
/** @deprecated Renombrado a `routeVoices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaVoces = routeVoices;


/** El audio como cuerpo de la respuesta: se copia a un buffer propio (el motor puede devolver uno compartido). */
function body(audio: Uint8Array): ArrayBuffer {
  const copia = new Uint8Array(audio.byteLength);
  copia.set(audio);
  return copia.buffer;
}

/** La ruta `POST voz/s/sintetizar`: el audio binario (con las cabeceras de la voz usada). */
export async function routeSynthesize(plugin: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
  const a = await synthesize(plugin, i.body);
  const headers = new Headers({
    [HEADER_CONTENT]: a.mime,
    [HEADER_VOICE]: a.voz,
    [HEADER_PROFILE]: a.perfil,
    [HEADER_OPTIONS]: VALUE_NOSNIFF,
  });
  if (a.guardado?.url) headers.set(HEADER_FILE_URL, a.guardado.url);
  return new Response(body(a.bytes), { status: 200, headers });
}
/** @deprecated Renombrado a `routeSynthesize` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaSintetizar = routeSynthesize;

