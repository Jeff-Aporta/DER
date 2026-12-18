/**
 * Controller genérico de proveedor de LLM: DER NO llama a ningún modelo. El consumidor declara sus acciones (transcribir,
 * responder…, con su propia API y su credencial del singleton) y las reglas de qué hacer con cada tipo de entrada; los plugins
 * solo preguntan `planPara(mime)` y ejecutan lo que el consumidor vinculó.
 *
 * ```ts
 * const llm = proveedorLlm({
 *   credencial: "llm",
 *   acciones: { transcribir: ({ bytes, mime }, cred) => miStt(bytes, mime, cred["apiKey"]) },
 *   reglas: [{ mime: "audio/*", accion: "transcribir", conservar: false }, { mime: "image/*", conservar: true }],
 * });
 * servicios.vincular("llm", llm);
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { services } from "./services.ts";
import type { InputLlm, ImageInput, MessageInput, ProviderLlm, ProviderLlmDef, RuleInput } from "./schemas.ts";

/** ¿Un mime casa con un patrón (`audio/*` o exacto)? */
function casa(pattern: string, mime: string): boolean {
  const m = mime.toLowerCase().split(";")[0]!.trim();
  const p = pattern.toLowerCase();
  return p.endsWith("/*") ? m.startsWith(p.slice(0, -1)) : m === p;
}

/** Arma el controller a partir de la definición del consumidor. */
export function providerLlm(def: ProviderLlmDef): ProviderLlm {
  return {
    /** Primera regla que casa con el mime, o `null` (sin regla: se conserva tal cual). */
    planPara(mime: string): RuleInput | null { return def.reglas.find((r) => casa(r.mime, mime)) ?? null; },
    /** ¿Hay credencial y acción para ejecutar? Sin ellas el servicio es opcional y no se llama. */
    disponible(action: string): boolean {
      if (!def.acciones[action]) return false;
      return !def.credencial || services.credencial(def.credencial) !== null;
    },
    /** Ejecuta una acción del consumidor con su credencial; devuelve el texto que produjo. */
    ejecutar(action: string, input: InputLlm): Promise<string> {
      const fn = def.acciones[action];
      if (!fn) throw new Error(`El proveedor de LLM no tiene la acción "${action}"`);
      return fn(input, (def.credencial ? services.credencial(def.credencial) : null) ?? {});
    },
  };
}
/** @deprecated Renombrado a `providerLlm` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const proveedorLlm = providerLlm;


/** Bytes a `data:` URL, para mandar una imagen como parte de la entrada de un modelo. */
export function dataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Entrada multimodal de un modelo tipo «responses»: un mensaje de usuario con su texto y sus imágenes. */
export function inputConImages(text: string, images: ImageInput[] = []): MessageInput[] {
  return [{ role: "user", content: [{ type: "input_text", text: text }, ...images.map((i) => ({ type: "input_image" as const, image_url: i.url }))] }];
}
/** @deprecated Renombrado a `inputConImages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const entradaConImagenes = inputConImages;

