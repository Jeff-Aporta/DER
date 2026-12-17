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

const RAIZ = "src/03-plugins";
const BASE = "@Jeff-Aporta/DER/src/03-plugins";

/** Las carpetas de un nivel (con su nombre y si es directorio). */
async function nivel(ruta: string): Promise<{ nombre: string; dir: boolean }[]> {
  const out: { nombre: string; dir: boolean }[] = [];
  for await (const entry of Deno.readDir(ruta)) out.push({ nombre: entry.name, dir: entry.isDirectory });
  return out;
}

/** Los plugins de DER: las carpetas de segundo nivel (una por plugin). */
async function plugins(): Promise<string[]> {
  const out: string[] = [];
  for (const grupo of await nivel(RAIZ)) {
    if (!grupo.dir) continue;
    for (const plugin of await nivel(`${RAIZ}/${grupo.nombre}`)) {
      if (!plugin.dir) continue;
      out.push(`${RAIZ}/${grupo.nombre}/${plugin.nombre}`);
    }
  }
  return out.sort();
}

/** Los ficheros del repo que se llaman `mcp.ts` (no debe haber ninguno). */
async function ficherosMcp(): Promise<string[]> {
  const out: string[] = [];
  async function recorre(ruta: string): Promise<void> {
    for (const entrada of await nivel(ruta)) {
      const completa = `${ruta}/${entrada.nombre}`;
      if (entrada.dir) await recorre(completa);
      else if (entrada.nombre === "mcp.ts") out.push(completa);
    }
  }
  await recorre("src");
  return out;
}

/** Los exports de un módulo que son un `PluginDef` (un objeto con `name` y su forma de plugin). */
function defsDe(mod: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const valor of Object.values(mod)) {
    if (!valor || typeof valor !== "object") continue;
    const def = valor as Record<string, unknown>;
    if (typeof def["name"] !== "string") continue;
    if (!("entities" in def) && !("irregularPaths" in def) && !("rootPaths" in def) && !("mcp" in def)) continue;
    out.push(def);
  }
  return out;
}

Deno.test("detector mcp-faltante: no queda ningun mcp.ts en el repo", async () => {
  const ficheros = await ficherosMcp();
  assertEquals(ficheros, [], `mcp.ts prohibidos: ${ficheros.join(", ")}`);
});

Deno.test("detector mcp-faltante: todo plugin con ServerPluginDef declara su MCP en el server.ts", async () => {
  const sinMcp: string[] = [];
  const enCliente: string[] = [];
  const vacios: string[] = [];
  for (const carpeta of await plugins()) {
    const mod = await import(`${BASE}/${carpeta.replace(/^src\/03-plugins\//, "")}/server.ts`) as Record<string, unknown>;
    const defs = defsDe(mod);
    if (!defs.length) continue;
    const conMcp = defs.filter((d) => d["mcp"] !== undefined);
    const mcp = conMcp[0]?.["mcp"] as { entidades?: unknown; procedimientos?: unknown; herramientas?: unknown } | undefined;
    if (!mcp) {
      sinMcp.push(`${carpeta}: su ServerPluginDef no declara mcp`);
      continue;
    }
    const entidades = mcp.entidades === true || (Array.isArray(mcp.entidades) && mcp.entidades.length > 0);
    const procedimientos = mcp.procedimientos === true || (Array.isArray(mcp.procedimientos) && mcp.procedimientos.length > 0);
    const herramientas = Array.isArray(mcp.herramientas) && mcp.herramientas.length > 0;
    if (!entidades && !procedimientos && !herramientas) vacios.push(`${carpeta}: su MCP no publica nada`);
    const indice = await import(`${BASE}/${carpeta.replace(/^src\/03-plugins\//, "")}/client.ts`) as Record<string, unknown>;
    for (const def of defsDe(indice)) {
      if ("mcp" in def) enCliente.push(`${carpeta}: el client.ts (cliente) declara MCP; vive en el server.ts`);
    }
  }
  assertEquals(sinMcp, []);
  assertEquals(vacios, []);
  assertEquals(enCliente, []);
});
