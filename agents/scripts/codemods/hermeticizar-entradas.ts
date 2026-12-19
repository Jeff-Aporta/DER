/**
 * Regenera las ENTRADAS PÚBLICAS de los plugins (`index.ts`) y los catálogos de funciones (`fns/index.ts`) con la
 * cabecera que el repo exige (la skill general y la particular por CDN, y el `docs/README.md` en las entradas).
 *
 * Uso: `deno run -A agents/scripts/codemods/hermeticizar-entradas.ts`
 */
const RAIZ = new URL("../../../", import.meta.url);
const PREFIJO = "src/03-plugins/";

/** La skill particular de cada carpeta de plugin. */
const PARTICULAR: Record<string, string> = {
  "01-sistema/sis-apps": "apps.md",
  "01-sistema/sis-disparadores": "disparadores.md",
  "01-sistema/sis-errores": "errores.md",
  "01-sistema/sis-mcp": "mcp.md",
  "01-sistema/sis-vistas": "vistas.md",
  "01-sistema/sis-voz": "voz.md",
  "01-sistema/sis-websocket": "plugins.md",
  "02-identidad/id-identity": "identity.md",
  "02-identidad/id-permisos": "permisos.md",
  "02-identidad/id-roles": "roles.md",
  "03-comunicacion/com-atencion": "atencion.md",
  "03-comunicacion/com-calificaciones": "calificaciones.md",
  "03-comunicacion/com-mensajes": "mensajes.md",
  "03-comunicacion/com-notificaciones": "notificaciones.md",
  "03-comunicacion/com-reacciones": "reacciones.md",
  "04-datos/dat-archivos": "archivos.md",
  "04-datos/dat-cdn": "cdn.md",
  "04-datos/dat-cuturl": "cuturl.md",
  "04-datos/dat-embeddings": "embeddings.md",
  "04-datos/dat-rag": "rag.md",
  "05-operacion-y-pagos/ops-penalizaciones": "penalizaciones.md",
  "05-operacion-y-pagos/ops-tks": "tks.md",
  "05-operacion-y-pagos/pag-pagos": "pagos.md",
};

const BASE = "https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/";

/** Los plugins del disco. */
const plugins: { grupo: string; plugin: string; dir: string }[] = [];
for await (const g of Deno.readDir(new URL(PREFIJO, RAIZ))) {
  if (!g.isDirectory || g.name === "00-common") continue;
  for await (const p of Deno.readDir(new URL(`${g.name}/`, new URL(PREFIJO, RAIZ)))) {
    if (!p.isDirectory) continue;
    plugins.push({ grupo: g.name, plugin: p.name, dir: `${PREFIJO}${g.name}/${p.name}` });
  }
}

/** La cabecera de un fichero de la capa de plugins (skills y docs). */
function cabecera(que: string, particular: string): string {
  return `/**
 * ${que}
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): ${BASE}README.md
 * Skill particular (agentes): ${BASE}${particular}
 */
`;
}

for (const { grupo, plugin, dir } of plugins) {
  const particular = PARTICULAR[`${grupo}/${plugin}`] ?? "plugins.md";
  const url = new URL(`${dir}/index.ts`, RAIZ);
  // ¿tiene catálogo de funciones? (`fns/index.ts` o `fns.ts`)
  let fns = "./fns/index.ts";
  try {
    await Deno.stat(new URL(`${dir}/fns/index.ts`, RAIZ));
  } catch {
    try {
      await Deno.stat(new URL(`${dir}/fns.ts`, RAIZ));
      fns = "./fns.ts";
    } catch {
      fns = "";
    }
  }
  const lineas = [`export * from "./client.ts";`];
  if (fns) lineas.push(`export * from "${fns}";`);
  lineas.push(`export * from "./server.ts";`);
  const texto = cabecera(
    `Entrada PÚBLICA del plugin \`${plugin}\`: el JSON transversal (cliente), los tipos, el catálogo de funciones y el JSON del server. Lo que hay dentro de la carpeta y no es esta entrada (\`fns/\`, \`schemas.ts\`) es INTERNO: nadie fuera de la carpeta lo importa.`,
    particular,
  ) + `${lineas.join("\n")}\n`;
  await Deno.writeTextFile(url, texto);
  console.log(`entrada: ${dir}/index.ts`);
}
