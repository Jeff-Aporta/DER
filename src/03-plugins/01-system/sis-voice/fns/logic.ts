/**
 * La LOGICA pura del plugin de voz: cómo se lee la fila de la base y cómo se fusiona un cambio con la voz que ya
 * tenía. Sin base de datos y sin motor: el server cablea, esta función decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import type { ChangesVoice, RowVoice, VoiceApp } from "../schemas.ts";
import { PREFIX_FILE_VOICE, SUFIJO_FILE_VOICE } from "../schemas.ts";

/** De la fila a la configuración tipada (con lo de por defecto si no se reconoce). */
export function aConfig(row: RowVoice | undefined, porDefault: VoiceApp): VoiceApp {
  if (!row) return porDefault;
  return {
    motor: (row.motor as VoiceApp["motor"]) ?? porDefault.motor,
    voz: row.voz ?? porDefault.voz,
    perfil: (row.perfil as VoiceApp["perfil"]) ?? porDefault.perfil,
    idioma: row.idioma ?? porDefault.idioma,
    tono: row.tono ?? null,
    activa: row.activa !== false,
  };
}

/** La voz nueva: lo que cambia sobre la voz que ya tenía (lo que no llega, se queda). */
export function mergeVoice(previa: VoiceApp, changes: ChangesVoice): VoiceApp {
  return {
    motor: changes.motor ?? previa.motor,
    voz: changes.voz ?? previa.voz,
    perfil: changes.perfil ?? previa.perfil,
    idioma: changes.idioma ?? previa.idioma,
    tono: changes.tono !== undefined ? changes.tono : previa.tono,
    activa: changes.activa ?? previa.activa,
  };
}
/** @deprecated Renombrado a `mergeVoice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fusionaVoz = mergeVoice;


/** El nombre del archivo del audio de una app (lo que se guarda en el almacen del consumidor). */
export function audioName(iapp: string): string { return PREFIX_FILE_VOICE + iapp + SUFIJO_FILE_VOICE; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `audioName` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nameAudio = audioName
/** @deprecated Renombrado a `nameAudio` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nombreAudio = nameAudio;
;
