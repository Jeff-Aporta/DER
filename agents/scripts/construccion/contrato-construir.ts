/**
 * Publica el CONTRATO del mensaje (`com-atencion/contrato/index.ts`) para quien no compila TypeScript: el módulo ES con zod
 * dentro (`mensaje.js`), sus tipos (`mensaje.d.ts`) y el JSON Schema de cada forma (`mensaje.schema.json`), que es lo que se le
 * da al agente en su instrucción. Se versionan en git: jsDelivr los sirve por el SHA de DER.
 *
 * `deno task contrato:build`
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { z } from "zod";
import * as contrato from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/contrato/index.ts";

const ROOT = new URL("../../../", import.meta.url);
/** Donde quedan los artefactos. */
export const CARPETA = new URL("dist/contrato/", ROOT);
const SOURCE = new URL("src/03-plugins/03-comunicacion/com-atencion/contrato/index.ts", ROOT);

/** Las formas que se publican, por el nombre de su tipo. */
const FORMAS = { Contenido: contrato.ZContenido, MensajeNuevo: contrato.ZMensajeNuevo, Propuesta: contrato.ZPropuesta, Entrega: contrato.ZEntrega, MensajeAtencion: contrato.ZMensaje, EventoMensaje: contrato.ZEventoMensaje, Capacidades: contrato.ZCapacidades } as const;

type Json = { [k: string]: unknown };
const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** El tipo de TypeScript de un JSON Schema de los que produce el contrato. */
function typeOf(s: unknown): string {
  if (!isRecord(s)) return "unknown";
  if ("const" in s) return JSON.stringify(s["const"]);
  if (Array.isArray(s["enum"])) return s["enum"].map((v) => JSON.stringify(v)).join(" | ");
  const union = s["anyOf"] ?? s["oneOf"];
  if (Array.isArray(union)) return [...new Set(union.map(typeOf))].join(" | ");
  if (Array.isArray(s["type"])) return s["type"].map((type) => typeOf({ ...s, type })).join(" | ");
  if (s["type"] === "array") {
    const item = typeOf(s["items"]);
    return item.includes(" | ") ? `(${item})[]` : `${item}[]`;
  }
  if (s["type"] === "object") {
    const required = new Set(Array.isArray(s["required"]) ? s["required"] : []);
    return `{ ${Object.entries(isRecord(s["properties"]) ? s["properties"] : {}).map(([k, v]) => `${k}${required.has(k) ? "" : "?"}: ${typeOf(v)}`).join("; ")} }`;
  }
  return ({ string: "string", number: "number", integer: "number", boolean: "boolean", null: "null" } as Record<string, string>)[String(s["type"])] ?? "unknown";
}

/** Los tipos y el JSON Schema, tal como deben quedar en disco. */
export async function artefactos(): Promise<Record<string, string>> {
  const schemas = Object.fromEntries(Object.entries(FORMAS).map(([name, zod]) => [name, z.toJSONSchema(zod, { io: "input" })]));
  const types = Object.entries(schemas).map(([name, s]) => `export type ${name} = ${typeOf(s)};`);
  const zods: Record<string, string> = { Contenido: "ZContenido", MensajeNuevo: "ZMensajeNuevo", Propuesta: "ZPropuesta", Entrega: "ZEntrega", MensajeAtencion: "ZMensaje", EventoMensaje: "ZEventoMensaje", Capacidades: "ZCapacidades" };
  const dts = [
    "// Generado por `deno task contrato:build` desde `contrato/index.ts`: no se edita a mano.",
    ...types,
    'export type CanalAtencion = Capacidades["canal"];',
    "export type FaltaContenido = { ruta: string; motivo: string };",
    "type Validador<T> = { parse(v: unknown): T; safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } };",
    ...Object.entries(zods).map(([type, name]) => `export const ${name}: Validador<${type}>;`),
    `export const VERSION_MENSAJE: ${contrato.VERSION_MENSAJE};`,
    "export const CAPACIDADES: Readonly<Record<CanalAtencion, Capacidades>>;",
    "export function ajustarA(contenido: Contenido, capacidades: Capacidades): FaltaContenido[];",
    "export function tieneContenido(contenido: Contenido): boolean;",
    'export function tipoDe(contenido: Contenido): MensajeAtencion["tipo"];',
    "export function contenidoDe(mensaje: MensajeAtencion): Contenido;",
    'export function estadoDeEntregas(entregas: readonly Entrega[]): MensajeAtencion["estado"] | null;',
    "export function entregasVigentes(entregas: readonly Entrega[]): Entrega[];",
    "export function falloDeEntregas(entregas: readonly Entrega[]): Entrega | null;",
    "",
  ].join("\n");
  return await Promise.resolve({ "mensaje.d.ts": dts, "mensaje.schema.json": `${JSON.stringify(schemas, null, 2)}\n` });
}

if (import.meta.main) {
  await Deno.mkdir(CARPETA, { recursive: true });
  for (const [name, text] of Object.entries(await artefactos())) await Deno.writeTextFile(new URL(name, CARPETA), text);
  const path = (u: URL): string => decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const bundle = new Deno.Command(Deno.execPath(), { args: ["bundle", "--platform", "browser", "--format", "esm", "--minify", "-o", path(new URL("mensaje.js", CARPETA)), path(SOURCE)], cwd: path(ROOT), stdout: "inherit", stderr: "inherit" });
  if (!(await bundle.output()).success) throw new Error("deno bundle falló: contrato/index.ts");
  console.log(`contrato: mensaje.js (${(await Deno.stat(new URL("mensaje.js", CARPETA))).size} bytes), mensaje.d.ts y mensaje.schema.json`);
}
