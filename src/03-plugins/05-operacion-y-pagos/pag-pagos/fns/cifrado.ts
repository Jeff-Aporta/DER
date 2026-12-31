/**
 * fns/cifrado.ts (plugin `pagos`) — el CIFRADO de las llaves de las pasarelas: se guardan cifradas (AES-GCM) y NUNCA
 * vuelven en una respuesta; de ellas solo sale la MASCARA (los ultimos caracteres).
 *
 * La clave sale de la configuracion del plugin (`cfg.cifrado.secreto`, normalmente `env:PAGOS_LLAVES`): sin secreto no
 * hay cifrado y el alta de una pasarela con llaves se rechaza.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */

/** La sal de la derivacion de la clave (fija: la clave sale del secreto, no de la sal). */
const SAL = new TextEncoder().encode("der-pagos-llaves-v1");

/** Las iteraciones de la derivacion de la clave (PBKDF2). */
const ITERACIONES = 10000;

/** El vector inicial del AES-GCM (nuevo en cada cifrado). */
const TAM_IV = 12;

/** La clave de cifrado, derivada del secreto del plugin. */
async function claveDe(secreto: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), "PBKDF2", false, ["deriveKey"]);
  return await crypto.subtle.deriveKey({ name: "PBKDF2", salt: SAL, iterations: ITERACIONES, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** A texto base64 (los bytes del navegador). */
function aBase64(datos: Uint8Array): string {
  let s = "";
  for (const b of datos) s += String.fromCharCode(b);
  return btoa(s);
}

/** Las llaves cifradas, en una sola cadena (base64 del vector inicial y del cifrado). */
export async function cifraLlaves(llaves: unknown, secreto: string): Promise<string> {
  const clave = await claveDe(secreto);
  const iv = crypto.getRandomValues(new Uint8Array(TAM_IV));
  const texto = new TextEncoder().encode(JSON.stringify(llaves ?? {}));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, clave, texto));
  const juntos = new Uint8Array(iv.length + cifrado.length);
  juntos.set(iv, 0);
  juntos.set(cifrado, iv.length);
  return aBase64(juntos);
}

/** La mascara de unas llaves: el nombre de cada una y sus ultimos cuatro caracteres (lo unico que se ve). */
export function mascaraDe(llaves: unknown): string {
  if (!llaves || typeof llaves !== "object") return "";
  const partes: string[] = [];
  for (const [clave, valor] of Object.entries(llaves as Record<string, unknown>)) {
    const texto = String(valor ?? "");
    partes.push(`${clave}:****${texto.slice(-4)}`);
  }
  return partes.join(", ");
}
