/**
 * La LOGICA pura del plugin de voz: cómo se lee la fila de la base y cómo se fusiona un cambio con la voz que ya
 * tenía. Sin base de datos y sin motor: el server cablea, esta función decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/voz.md
 */
import type { CambiosVoz, FilaVoz, VozApp } from "../schemas.ts";
import { PREFIJO_ARCHIVO_VOZ, SUFIJO_ARCHIVO_VOZ } from "../schemas.ts";

/** De la fila a la configuración tipada (con lo de por defecto si no se reconoce). */
export function aConfig(fila: FilaVoz | undefined, porDefecto: VozApp): VozApp {
  if (!fila) return porDefecto;
  return {
    motor: (fila.motor as VozApp["motor"]) ?? porDefecto.motor,
    voz: fila.voz ?? porDefecto.voz,
    perfil: (fila.perfil as VozApp["perfil"]) ?? porDefecto.perfil,
    idioma: fila.idioma ?? porDefecto.idioma,
    tono: fila.tono ?? null,
    activa: fila.activa !== false,
  };
}

/** La voz nueva: lo que cambia sobre la voz que ya tenía (lo que no llega, se queda). */
export function fusionaVoz(previa: VozApp, cambios: CambiosVoz): VozApp {
  return {
    motor: cambios.motor ?? previa.motor,
    voz: cambios.voz ?? previa.voz,
    perfil: cambios.perfil ?? previa.perfil,
    idioma: cambios.idioma ?? previa.idioma,
    tono: cambios.tono !== undefined ? cambios.tono : previa.tono,
    activa: cambios.activa ?? previa.activa,
  };
}

/** El nombre del archivo del audio de una app (lo que se guarda en el almacen del consumidor). */
export function audioName(iapp: string): string { return PREFIJO_ARCHIVO_VOZ + iapp + SUFIJO_ARCHIVO_VOZ; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `audioName` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nombreAudio = audioName;
