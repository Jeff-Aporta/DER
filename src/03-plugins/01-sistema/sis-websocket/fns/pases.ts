/**
 * pases.ts — el ALMACEN de pases: el pase de un solo uso con el que se abre el canal en vivo.
 *
 * Un WebSocket del navegador no admite cabeceras, y una direccion acaba en los registros del proxy y en el
 * historial del navegador. Por eso la credencial de la sesion NO viaja en la direccion: el cliente pide un **pase**
 * por HTTP (con la sesion en la cabecera) y abre el canal con `?pase=<pase>`.
 *
 * - El pase es aleatorio (128 bits o mas), vale `TTL_PASE_MS` (30 s) y **una sola vez**: `gastar` lo borra.
 * - No es la sesion ni se puede convertir en ella: solo abre el canal. Lo que muta datos va por HTTP.
 * - Al conectar se vuelve a comprobar la sesion: si se cerro entre medias, no entra (eso lo hace la sala).
 * - Tope de pases vivos: al llegar se quitan los vencidos y, si no cabe, `crear` devuelve `null` (el consumidor
 *   responde 429). La memoria no crece con el abuse.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { TOPE_PASES, TTL_PASE_MS } from "../schemas.ts";
import type { AlmacenDePases, CanjeDePase, ClaimsPase, Credenciales, OpcionesAlmacenPases, Pase } from "../schemas.ts";

/** Un pase aleatorio de 128 bits o mas (32 bytes en hexadecimal: 64 caracteres, impossible de adivinar). */
function paseAleatorio(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** El almacen de pases: los que estan vivos, con tope y caducidad. */
export class AlmacenPases implements AlmacenDePases {
  readonly #vivos = new Map<string, CanjeDePase & { vence: number }>();
  readonly #tope: number;
  readonly #ttl: number;
  readonly #ahora: () => number;

  constructor(opciones: OpcionesAlmacenPases = {}) {
    this.#tope = opciones.tope ?? TOPE_PASES;
    this.#ttl = opciones.ttlMs ?? TTL_PASE_MS;
    this.#ahora = opciones.ahora ?? (() => Date.now());
  }

  /** Cuantos pases vivos hay ahora mismo. */
  get cantidad(): number { return this.#vivos.size; }

  /**
   * Crea un pase para unos claims (los de la sesion que lo pide). Si el tope esta lleno, quita los vencidos y, si
   * aun no cabe, devuelve `null`: el consumidor responde 429 y la memoria no crece.
   *
   * `cabeceras` son las de la peticion HTTP que pide el pase (`authorization`, `cookie`…): con ellas lee el canal.
   */
  crear(claims: ClaimsPase, cabeceras: Credenciales = {}): Pase | null {
    this.#limpia();
    if (this.#vivos.size >= this.#tope) return null;
    const pase = paseAleatorio();
    this.#vivos.set(pase, { claims: { ...claims }, cabeceras: { ...cabeceras }, vence: this.#ahora() + this.#ttl });
    return { pase, segundos: Math.round(this.#ttl / 1000) };
  }

  /** Gasta un pase: la segunda vez ya no existe (ni vale, ni esta). */
  gastar(pase: string): ClaimsPase | null { return this.canjear(pase)?.claims ?? null; }

  /** Gasta un pase y entrega tambien las cabeceras que se guardaron con el. */
  canjear(pase: string): CanjeDePase | null {
    const vivo = this.#vivos.get(pase);
    if (!vivo) return null;
    this.#vivos.delete(pase);
    if (vivo.vence <= this.#ahora()) return null;
    return { claims: vivo.claims, cabeceras: vivo.cabeceras };
  }

  /** Quita los pases vencidos: lo que nadie gasto no se queda ocupando memoria. */
  #limpia(): void {
    const ahora = this.#ahora();
    for (const [pase, vivo] of [...this.#vivos]) {
      if (vivo.vence <= ahora) this.#vivos.delete(pase);
    }
  }
}
