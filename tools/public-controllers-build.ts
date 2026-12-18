/**
 * Construye `src/02-controllers/public-controllers/core.js`: el núcleo que sirve `GET public-controllers/core.<hash>.js`
 * (el lado cliente de DER + zod + los JSON de cliente de los plugins de DER). Se versiona en git: es el artefacto que
 * el servidor sirve y el front importa (UNA sola copia, un solo `registry`).
 *
 * La primera línea declara de qué DER y de qué zod salió y qué plugins trae; el servidor la lee para el manifiesto.
 *
 * `deno task public-controllers:core`
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { plugins } from "@Jeff-Aporta/DER/tools/public-controllers-core.ts";

const root = new URL("../", import.meta.url);
const route = (u: URL): string => decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, "$1"));

/** El SHA de HEAD (con `-sucio` si el árbol tiene cambios): de qué DER salió el núcleo. */
async function shaOfDer(): Promise<string> {
  const read = async (args: string[]): Promise<string> => {
    const { success, stdout } = await new Deno.Command("git", { args, cwd: route(root) }).output();
    return success ? new TextDecoder().decode(stdout).trim() : "";
  };
  const head = await read(["rev-parse", "HEAD"]);
  if (!head) return "desconocido";
  // el propio core.js (lo que se está construyendo) no cuenta como cambio del árbol
  const sucio = (await read(["status", "--porcelain", "--", ".", ":(exclude)src/02-controllers/public-controllers/core.js"])).length > 0;
  return sucio ? `${head}-sucio` : head;
}

/** El sha256 en hexadecimal de un texto. */
async function sha256Of(texto: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const config = JSON.parse(await Deno.readTextFile(new URL("deno.json", root))) as {
  imports: Record<string, string>;
};
const zod = /@([^@]+)$/.exec(config.imports["zod"] ?? "")?.[1] ?? "desconocido";
const der = await shaOfDer();
const input = route(new URL("tools/public-controllers-core.ts", root));
const salida = new URL("src/02-controllers/public-controllers/core.js", root);
const temporal = await Deno.makeTempFile({ suffix: ".js" });
const cmd = new Deno.Command(Deno.execPath(), {
  args: ["bundle", "--platform", "browser", "--format", "esm", "--minify", "-o", temporal, input],
  cwd: route(root),
  stdout: "inherit",
  stderr: "inherit",
});
const { success } = await cmd.output();
if (!success) throw new Error("deno bundle falló: tools/public-controllers-core.ts");
const body = await Deno.readTextFile(temporal);
await Deno.remove(temporal);
const names = Object.keys(plugins).sort();
const texto = `/* der=${der} zod=${zod} plugins=${names.join(",")} */\n${body}`;
await Deno.writeTextFile(salida, texto);
const sha = await sha256Of(texto);
console.log(
  `[public-controllers] core.js (${new TextEncoder().encode(texto).length} bytes) · sha256 ${
    sha.slice(0, 16)
  } · der ${der} · zod ${zod} · ${names.length} plugins`,
);
