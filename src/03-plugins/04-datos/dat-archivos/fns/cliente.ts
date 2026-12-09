/**
 * fns/cliente.ts (plugin de gestión de archivos) — las operaciones del cliente: la subida de un binario (con su query) y
 * la URL que se arma. Sin servidor: el plugin armado las expone como métodos.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ArchivoPublico, SubirOpciones } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import { MIME_ARCHIVOS, NOMBRE_GENERAL } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";

/** Query de texto a partir de las opciones (sin los vacíos). */
function aQuery(opciones: Record<string, unknown>): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(opciones)) if (v !== undefined && v !== null) q.set(k, String(v));
  return q;
}

/** `POST archivos/subir?...`: cuerpo binario con el mime en `x-archivo-mime`; devuelve el archivo con su URL firmada. */
export async function subirArchivo(this: ClientPlugin, archivo: Blob, opciones: SubirOpciones = {}): Promise<ArchivoPublico> {
  const nombre = opciones.nombre ?? (archivo as Blob & { name?: string }).name ?? NOMBRE_GENERAL;
  const headers = new Headers(await this.headers());
  headers.set("content-type", MIME_ARCHIVOS);
  headers.set("x-archivo-mime", archivo.type || MIME_ARCHIVOS);
  const base = String(this.config.baseUrl).replace(/\/+$/, "");
  const hacer = (this.config.fetch ?? fetch) as typeof fetch;
  const res = await hacer(`${base}/archivos/subir?${aQuery({ ...opciones, nombre })}`, { method: "POST", headers, body: archivo });
  const data = await res.json().catch(() => null) as (ArchivoPublico & { error?: string }) | null;
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as ArchivoPublico;
}
