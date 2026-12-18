/**
 * Detector BLOQUEANTE: el MCP de cada plugin vive en su `server.ts` (en el `ServerPluginDef`) y NO queda ningun
 * `mcp.ts` en el repo.
 *
 * - Todo plugin que tenga `ServerPluginDef` declara `mcp` (con al menos una entidad, un procedimiento o una
 *   herramienta): sin MCP no se publica, y el modelo no puede usar ese plugin.
 * - El `index.ts` (el JSON y el alias, lo del cliente) NO declara MCP: el MCP es del servidor.
 * - No existe ningun `mcp.ts`: la definición vive en el `server.ts` del plugin.
 */
import { assertEquals } from "@std/assert";

const ROOT = "src/03-plugins";
const BASE = "@Jeff-Aporta/DER/src/03-plugins";

/** Las carpetas de un nivel (con su nombre y si es directorio). */
async function nivel(route: string): Promise<{ nombre: string; dir: boolean }[]> {
  const out: { nombre: string; dir: boolean }[] = [];
  for await (const entry of Deno.readDir(route)) out.push({ nombre: entry.name, dir: entry.isDirectory });
  return out;
}

/** Los plugins de DER: las carpetas de segundo nivel (una por plugin). */
async function plugins(): Promise<string[]> {
  const out: string[] = [];
  for (const group of await nivel(ROOT)) {
    if (!group.dir) continue;
    for (const plugin of await nivel(`${ROOT}/${group.nombre}`)) {
      if (!plugin.dir) continue;
      out.push(`${ROOT}/${group.nombre}/${plugin.nombre}`);
    }
  }
  return out.sort();
}

/** Los ficheros del repo que se llaman `mcp.ts` (no debe haber ninguno). */
async function filesMcp(): Promise<string[]> {
  const out: string[] = [];
  async function recorre(route: string): Promise<void> {
    for (const input of await nivel(route)) {
      const complete = `${route}/${input.nombre}`;
      if (input.dir) await recorre(complete);
      else if (input.nombre === "mcp.ts") out.push(complete);
    }
  }
  await recorre("src");
  return out;
}

/** Los exports de un módulo que son un `PluginDef` (un objeto con `name` y su forma de plugin). */
function defsOf(mod: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const value of Object.values(mod)) {
    if (!value || typeof value !== "object") continue;
    const def = value as Record<string, unknown>;
    if (typeof def["name"] !== "string") continue;
    if (!("entities" in def) && !("irregularPaths" in def) && !("rootPaths" in def) && !("mcp" in def)) continue;
    out.push(def);
  }
  return out;
}

Deno.test("detector mcp-faltante: no queda ningun mcp.ts en el repo", async () => {
  const files = await filesMcp();
  assertEquals(files, [], `mcp.ts prohibidos: ${files.join(", ")}`);
});

Deno.test("detector mcp-faltante: todo plugin con ServerPluginDef declara su MCP en el server.ts", async () => {
  const withoutMcp: string[] = [];
  const enClient: string[] = [];
  const empty: string[] = [];
  for (const folder of await plugins()) {
    const mod = await import(`${BASE}/${folder.replace(/^src\/03-plugins\//, "")}/server.ts`) as Record<string, unknown>;
    const defs = defsOf(mod);
    if (!defs.length) continue;
    const conMcp = defs.filter((d) => d["mcp"] !== undefined);
    const mcp = conMcp[0]?.["mcp"] as { entidades?: unknown; procedimientos?: unknown; herramientas?: unknown } | undefined;
    if (!mcp) {
      withoutMcp.push(`${folder}: su ServerPluginDef no declara mcp`);
      continue;
    }
    const entities = mcp.entidades === true || (Array.isArray(mcp.entidades) && mcp.entidades.length > 0);
    const procedimientos = mcp.procedimientos === true || (Array.isArray(mcp.procedimientos) && mcp.procedimientos.length > 0);
    const tools = Array.isArray(mcp.herramientas) && mcp.herramientas.length > 0;
    if (!entities && !procedimientos && !tools) empty.push(`${folder}: su MCP no publica nada`);
    const index = await import(`${BASE}/${folder.replace(/^src\/03-plugins\//, "")}/client.ts`) as Record<string, unknown>;
    for (const def of defsOf(index)) {
      if ("mcp" in def) enClient.push(`${folder}: el client.ts (cliente) declara MCP; vive en el server.ts`);
    }
  }
  assertEquals(withoutMcp, []);
  assertEquals(empty, []);
  assertEquals(enClient, []);
});
