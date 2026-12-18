/**
 * Criptografía común a los plugins, sobre WebCrypto (Deno, Node, Workers, navegador): sin dependencias.
 *
 * - Contraseñas: PBKDF2-SHA256 (sal aleatoria de 16 bytes) sobre HMAC-SHA256(pepper, contraseña): el pepper hace que un
 *   volcado de la tabla no sirva para atacar los hashes. Formato: `pbkdf2-sha256$<iteraciones>$<sal b64url>$<hash b64url>`.
 * - JWT HS384 (simétrico) y ES256 (asimétrico, JWK/JWKS). La verificación SOLO acepta el algoritmo esperado (`alg: none` se
 *   rechaza), compara la firma con `crypto.subtle.verify` (tiempo constante) y distingue vencido de inválido.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { JwtClaims } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZJwtClaims } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Bytes → base64url sin relleno. */
export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url → bytes. */
export function b64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Id aleatorio url-safe (sesiones, `jti`). */
export function randomId(bytes = 16): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

function hmacKey(secret: string, hash: "SHA-256" | "SHA-384"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash }, false, ["sign", "verify"]);
}

/** Comparación en tiempo constante de dos arreglos de bytes. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** Firma HMAC-SHA256 de un texto en base64url (URLs firmadas, tickets de corta vida). */
export async function firmarHmac(secret: string, text: string): Promise<string> {
  return b64urlEncode(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret, "SHA-256"), enc.encode(text))));
}

/** ¿`firma` corresponde a `texto`? En tiempo constante. */
export async function verifyHmac(secret: string, text: string, firma: string): Promise<boolean> {
  return timingSafeEqual(enc.encode(await firmarHmac(secret, text)), enc.encode(firma));
}
/** @deprecated Renombrado a `verifyHmac` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const verificarHmac = verifyHmac;


async function derive(password: string, secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const peppered = await crypto.subtle.sign("HMAC", await hmacKey(secret, "SHA-256"), enc.encode(password));
  const key = await crypto.subtle.importKey("raw", peppered, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

/** Hash de una contraseña: `pbkdf2-sha256$<iter>$<sal>$<hash>` con sal aleatoria y pepper. */
export async function hashPassword(password: string, secret: string, iterations = 100_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, secret, salt, iterations);
  return ["pbkdf2-sha256", String(iterations), b64urlEncode(salt), b64urlEncode(hash)].join("$");
}

/** ¿La contraseña corresponde al hash guardado? (tiempo constante; formato inválido → false). */
export async function verifyPassword(password: string, stored: string, secret: string): Promise<boolean> {
  const [algo, iter, salt, hash] = stored.split("$");
  if (algo !== "pbkdf2-sha256" || !iter || !salt || !hash) return false;
  const iterations = Number(iter);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;
  const computed = await derive(password, secret, b64urlDecode(salt), iterations);
  return timingSafeEqual(computed, b64urlDecode(hash));
}

const JWT_HEADER = b64urlEncode(enc.encode(JSON.stringify({ alg: "HS384", typ: "JWT" })));

/** JWT HS384 con los claims dados. */
export async function signJwt(claims: JwtClaims, secret: string): Promise<string> {
  const body = `${JWT_HEADER}.${b64urlEncode(enc.encode(JSON.stringify(claims)))}`;
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret, "SHA-384"), enc.encode(body));
  return `${body}.${b64urlEncode(new Uint8Array(sig))}`;
}

const invalid = (detail: string) => new HttpError(401, `Token inválido: ${detail}`);

/** Verifica firma, algoritmo, forma y vigencia. Lanza `HttpError(401)` ("Token vencido" / "Token inválido: ..."). */
export async function verifyJwt(
  token: string,
  secret: string,
  opts: { issuer?: string; now?: number } = {},
): Promise<JwtClaims> {
  const parts = token.split(".");
  const [h, p, s] = parts;
  if (parts.length !== 3 || !h || !p || !s) throw invalid("formato");
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(dec.decode(b64urlDecode(h)));
    payload = JSON.parse(dec.decode(b64urlDecode(p)));
  } catch {
    throw invalid("no es JSON");
  }
  if (!header || typeof header !== "object" || (header as Record<string, unknown>)["alg"] !== "HS384") {
    throw invalid("algoritmo no admitido");
  }
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret, "SHA-384"), b64urlDecode(s), enc.encode(`${h}.${p}`));
  if (!ok) throw invalid("firma");
  const claims = ZJwtClaims.safeParse(payload);
  if (!claims.success) throw invalid("claims");
  if (opts.issuer !== undefined && claims.data.iss !== opts.issuer) throw invalid("emisor");
  if (claims.data.exp * 1000 <= (opts.now ?? Date.now())) throw new HttpError(401, "Token vencido");
  return claims.data;
}

/* ── ES256 (ECDSA P-256) + JWK: firma asimétrica para que usrs firme y las demás verifiquen ──
 * WebCrypto de Deno/Node devuelve la firma ECDSA en formato raw r‖s (64 bytes), que es exactamente
 * lo que JWT ES256 usa: no hay que convertir DER. */

/** Genera un par ECDSA P-256 (extraíble). */
export async function generateEs256KeyPair(): Promise<CryptoKeyPair> {
  return await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
}

/** Llave privada ECDSA P-256 desde un JWK (para firmar). */
export async function importEs256PrivateKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
}

/** Llave pública ECDSA P-256 desde un JWK (para verificar). */
export async function importEs256PublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
}

/** Firma un JWT con ES256 (firma raw r‖s). */
export async function signJwtEs256(claims: JwtClaims, privateKey: CryptoKey, kid?: string): Promise<string> {
  const header = b64urlEncode(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT", ...(kid ? { kid } : {}) })));
  const body = `${header}.${b64urlEncode(enc.encode(JSON.stringify(claims)))}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, enc.encode(body));
  return `${body}.${b64urlEncode(new Uint8Array(sig))}`;
}

/** Verifica un JWT ES256 contra la llave pública. */
export async function verifyJwtEs256(
  token: string,
  publicKey: CryptoKey,
  opts: { issuer?: string; now?: number } = {},
): Promise<JwtClaims> {
  const parts = token.split(".");
  const [h, p, s] = parts;
  if (parts.length !== 3 || !h || !p || !s) throw invalid("formato");
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(dec.decode(b64urlDecode(h)));
    payload = JSON.parse(dec.decode(b64urlDecode(p)));
  } catch {
    throw invalid("no es JSON");
  }
  if (!header || typeof header !== "object" || (header as Record<string, unknown>)["alg"] !== "ES256") {
    throw invalid("algoritmo no admitido");
  }
  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    b64urlDecode(s),
    enc.encode(`${h}.${p}`),
  );
  if (!ok) throw invalid("firma");
  const claims = ZJwtClaims.safeParse(payload);
  if (!claims.success) throw invalid("claims");
  if (opts.issuer !== undefined && claims.data.iss !== opts.issuer) throw invalid("emisor");
  if (claims.data.exp * 1000 <= (opts.now ?? Date.now())) throw new HttpError(401, "Token vencido");
  return claims.data;
}
