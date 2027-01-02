/**
 * Construye `src/03-plugins/01-sistema/sis-websocket/fns/vivo.js`: el BUNDLE ESM del canal en vivo (lo que el navegador
 * importa por CDN, con pin por SHA). Se versiona en git: es el artefacto que se sirve.
 *
 * La primera línea declara de qué DER y de qué zod salió; el bundle lleva el canal del navegador (un solo socket,
 * avisos, salas, lecturas y la puesta al dia) y nada del servidor.
 *
 * `deno task vivo:bundle`
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
const raiz = new URL("../../../", import.meta.url);
const ruta = (u: URL): string => decodeURIComponent(u.pathname.replace(/^([A-Za-z]:)/, "$1"));

/** El SHA de HEAD (con `-sucio` si el árbol tiene cambios): de qué DER salió el bundle. */
async function shaDeDer(): Promise<string> {
  const leer = async (args: string[]): Promise<string> => {
    const { success, stdout } = await new Deno.Command("git", { args, cwd: ruta(raiz) }).output();
    if (!success) return "";
    return new TextDecoder().decode(stdout).trim();
  };
  const head = await leer(["rev-parse", "HEAD"]);
  if (!head) return "desconocido";
  // el propio bundle (lo que se está construyendo) no cuenta como cambio del árbol
  const sucio = (await leer(["status", "--porcelain", "--", ".", ":(exclude)src/03-plugins/01-sistema/sis-websocket/fns/vivo.js"])).length > 0;
  return sucio ? `${head}-sucio` : head;
}

/** El sha256 en hexadecimal de un texto. */
async function sha256De(texto: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const config = JSON.parse(await Deno.readTextFile(new URL("deno.json", raiz))) as {
  imports: Record<string, string>;
};
const zod = /@([^@]+)$/.exec(config.imports["zod"] ?? "")?.[1] ?? "desconocido";
const der = await shaDeDer();
const entrada = ruta(new URL("agents/scripts/construccion/vivo-entrada.ts", raiz));
const salida = new URL("src/03-plugins/01-sistema/sis-websocket/fns/vivo.js", raiz);
const temporal = await Deno.makeTempFile({ suffix: ".js" });
const cmd = new Deno.Command(Deno.execPath(), {
  args: ["bundle", "--platform", "browser", "--format", "esm", "--minify", "-o", temporal, entrada],
  cwd: ruta(raiz),
  stdout: "inherit",
  stderr: "inherit",
});
const { success } = await cmd.output();
if (!success) throw new Error("deno bundle falló: agents/scripts/construccion/vivo-entrada.ts");
const cuerpo = await Deno.readTextFile(temporal);
await Deno.remove(temporal);
const texto = `/* der=${der} zod=${zod} canal=vivo */\n${cuerpo}`;
await Deno.writeTextFile(salida, texto);
const sha = await sha256De(texto);
console.log(
  `[vivo] vivo.js (${new TextEncoder().encode(texto).length} bytes) · sha256 ${sha.slice(0, 16)} · der ${der} · zod ${zod}`,
);
