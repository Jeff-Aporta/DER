/**
 * AsistenteController: EL asistente de IA de las apps. Uno solo, igual en todas: dsh piensa y sigue los pasos, el modelo lo pone el
 * proveedor (hoy OpenRouter, solo gratis) y todo lo que lee o hace pasa por el MCP de la app con el JWT de la persona.
 *
 * La app solo personaliza: instrucciones, modelos, capacidades, su MCP y las llaves.
 *
 * ```ts
 * const asistente = new AsistenteController({ nombre: "ventas", instrucciones: "…", mcp: (r) => router.fetch(r), llaves: [LLAVE_1, LLAVE_2] });
 * const r = await asistente.pide({ mensaje: "¿Cuánto vendimos hoy?", sesion: jwtDeLaPersona });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/asistente.md
 */
import { dshDe, valorDe } from "@Jeff-Aporta/DER/src/02-controllers/asistente/dsh.ts";
import { openRouter } from "@Jeff-Aporta/DER/src/02-controllers/asistente/openrouter.ts";
import { abrePuerta } from "@Jeff-Aporta/DER/src/02-controllers/asistente/puerta.ts";
import { ZAsistenteCfg } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";
import type { AsistenteCfg, AsistentePeticion, AsistenteRespuesta, Dsh, ProveedorIA, Puerta } from "@Jeff-Aporta/DER/src/02-controllers/asistente/schemas.ts";

/** Cuanto vale una consulta del cupo, y cuanto descansa un modelo que fallo. */
const CUPO_MS = 60_000;
const DESCANSO_MS = 90_000;
/** Con menos tiempo que este ya no se empieza con otro modelo. */
const MINIMO_MS = 4000;

/** El asistente de una app. No enciende nada hasta la primera peticion (o `enciende`). */
export class AsistenteController {
  /** Lo que personalizo la app. */
  readonly cfg: AsistenteCfg;
  /** Los modelos, en el orden en que se prueban. */
  readonly modelos: string[];
  #proveedor: ProveedorIA;
  #dsh: Dsh | null = null;
  #puerta: Puerta | null = null;
  #cupos: { visto: number; orden: number[] } = { visto: 0, orden: [] };
  #descansan = new Map<string, number>();
  #haciendo = 0;

  constructor(cfg: AsistenteCfg) {
    const llaves = [...new Set(cfg.llaves.map((k) => k.trim()).filter(Boolean))];
    ZAsistenteCfg.parse({ ...cfg, llaves });
    this.cfg = { ...cfg, llaves };
    this.#proveedor = cfg.proveedor ?? openRouter;
    this.modelos = cfg.modelos ?? this.#proveedor.modelos;
    const prohibido = this.modelos.find((m) => !this.#proveedor.permite(m));
    if (prohibido) throw new Error(`${this.#proveedor.nombre}: ese modelo no se puede usar, solo gratis: ${prohibido}`);
  }

  /**
   * Las llaves que sirven, de la que tiene mas peticiones libres a la que menos. Son posiciones de `cfg.llaves`. Pasado un minuto se vuelve
   * a preguntar sin hacer esperar: mientras tanto vale lo ultimo que se supo.
   */
  async llaves(pide: typeof fetch = fetch): Promise<number[]> {
    if (!this.#cupos.visto || (!this.#cupos.orden.length && Date.now() - this.#cupos.visto > CUPO_MS)) await this.#pregunta(pide);
    else if (Date.now() - this.#cupos.visto > CUPO_MS) void this.#pregunta(pide);
    return this.#cupos.orden;
  }

  async #pregunta(pide: typeof fetch): Promise<void> {
    this.#cupos.visto = Date.now();
    const cupos = await Promise.all(this.cfg.llaves.map(async (llave, i) => ({ i, n: await this.#proveedor.cupo(llave, pide) })));
    this.#cupos = { visto: Date.now(), orden: cupos.filter((c) => c.n > 0).sort((a, b) => b.n - a.n).map((c) => c.i) };
  }

  /** Lo deja encendido antes de la primera peticion. */
  enciende(): void {
    this.#arranca().dsh.enciende();
    void this.llaves();
  }

  #arranca(): { dsh: Dsh; puerta: Puerta } {
    if (!this.cfg.llaves.length) throw new Error(`El asistente no tiene llaves de ${this.#proveedor.nombre}`);
    return { dsh: this.#dsh ??= dshDe(this.cfg, this.#proveedor, this.modelos), puerta: this.#puerta ??= abrePuerta(this.cfg.mcp, this.cfg.capacidades) };
  }

  /**
   * Le pide algo. Prueba los modelos en orden, cada uno primero con la llave de mas cupo. Si un modelo ya escribio algo, no se repite con
   * otro: se haria dos veces. Lanza si ninguno pudo, con el motivo de cada uno.
   */
  async pide(p: AsistentePeticion): Promise<AsistenteRespuesta> {
    if (!p.sesion) throw new Error("El asistente necesita el permiso de quien pide (su JWT)");
    if (this.#haciendo >= (this.cfg.aLaVez ?? 3)) throw new Error("El asistente está ocupado: prueba en un momento");
    this.#haciendo++;
    const empezo = Date.now();
    try {
      const { dsh, puerta } = this.#arranca();
      const llaves = await this.llaves();
      if (!llaves.length) throw new Error(`Ninguna llave de ${this.#proveedor.nombre} tiene peticiones libres`);
      const turnos = this.modelos.flatMap((modelo) => llaves.map((i) => ({ modelo, i, valor: valorDe(this.#proveedor, i, modelo) })));
      const listos = turnos.filter((t) => (this.#descansan.get(t.valor) ?? 0) < Date.now());
      const fallos: string[] = [];
      // Un modelo lento o que contesta mal lo es con cualquier llave.
      const fuera = new Set<string>();
      for (const { modelo, i, valor } of listos.length ? listos : turnos) {
        if (fuera.has(modelo)) continue;
        const queda = this.cfg.plazo ? this.cfg.plazo - (Date.now() - empezo) : Infinity;
        if (queda < MINIMO_MS) {
          fallos.push("se acabó el tiempo");
          break;
        }
        const ms = Math.min(this.cfg.ms ?? 120_000, queda);
        const desde = Date.now();
        const pase = puerta.abre(p);
        let fallo = "";
        let texto = "";
        try {
          texto = await dsh.pide({ texto: textoDe(p), mcp: { nombre: this.cfg.nombre, url: puerta.url, token: pase.token }, ms, modelo: valor });
        } catch (e) {
          fallo = (e instanceof Error ? e.message : String(e)) || "falló";
          const lento = Date.now() - desde >= ms;
          if (lento) fuera.add(modelo);
          if (!pase.rechazado) for (const t of turnos) if (t.valor === valor || (lento && t.modelo === modelo)) this.#descansan.set(t.valor, Date.now() + DESCANSO_MS);
        } finally {
          puerta.cierra(pase);
        }
        const r: AsistenteRespuesta = { texto, modelo, herramientas: [...pase.hechas], propuestas: pase.propuestas };
        const cumplio = p.entrega ? pase.hechas.has(p.entrega.nombre) : !fallo && texto !== "";
        if (!cumplio) fallo ||= p.entrega ? "no entregó nada" : "no contestó";
        else {
          fallo = p.vale?.(r) ?? "";
          if (fallo) fuera.add(modelo);
        }
        this.cfg.registra?.({ modelo, llave: i + 1, ms: Date.now() - desde, herramientas: r.herramientas, fallo: fallo.slice(0, 300) });
        if (!fallo) return r;
        fallos.push(`${modelo} (llave ${i + 1}): ${fallo.slice(0, 200)}`);
        if (pase.escribio) break;
        if (pase.rechazado) throw new Error("El MCP no aceptó el permiso de quien pide");
      }
      throw new Error(`El asistente no pudo. ${fallos.join(" · ")}`);
    } finally {
      this.#haciendo--;
    }
  }

  /** Apaga dsh y la puerta. */
  async apaga(): Promise<void> {
    const dsh = this.#dsh;
    const puerta = this.#puerta;
    this.#dsh = null;
    this.#puerta = null;
    await dsh?.apaga();
    await puerta?.para();
  }
}

/** La peticion, con lo que ya se hablo. */
function textoDe(p: AsistentePeticion): string {
  if (!p.historial?.length) return p.mensaje;
  const antes = p.historial.map((m) => `${m.de === "persona" ? "Persona" : "Tú"}: ${m.texto}`).join("\n");
  return `LO QUE YA HABLARON:\n<<<\n${antes}\n>>>\n\nLO QUE PIDE AHORA:\n${p.mensaje}`;
}
