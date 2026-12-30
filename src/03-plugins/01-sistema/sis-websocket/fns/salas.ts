/**
 * salas.ts — las SALAS del canal: quien esta dentro de cada una.
 *
 * La presencia se cuenta POR PERSONA, no por pestana: la misma persona con tres pestanas abierta es una persona en
 * la sala (y los tres pestanas siguen recibiendo los avisos de la sala).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { Presencia } from "../schemas.ts";

/** Las salas del canal: que sockets hay en cada una. */
export class Salas {
  readonly #miembros = new Map<string, Set<string>>();
  readonly #personaDe: (idSocket: string) => string;

  constructor(personaDe: (idSocket: string) => string) { this.#personaDe = personaDe; }

  /** Entra un socket en una sala (si ya estaba, no se cuenta dos veces). */
  entrar(sala: string, idSocket: string): void {
    const dentro = this.#miembros.get(sala) ?? new Set<string>();
    dentro.add(idSocket);
    this.#miembros.set(sala, dentro);
  }

  /** Sale un socket de una sala. */
  salir(sala: string, idSocket: string): void {
    const dentro = this.#miembros.get(sala);
    if (!dentro) return;
    dentro.delete(idSocket);
    if (!dentro.size) this.#miembros.delete(sala);
  }

  /** Sale un socket de todas sus salas (cuando se desconecta) y devuelve por donde salio. */
  salirDe(idSocket: string): string[] {
    const salidas: string[] = [];
    for (const [sala, dentro] of [...this.#miembros]) {
      if (!dentro.has(idSocket)) continue;
      dentro.delete(idSocket);
      salidas.push(sala);
      if (!dentro.size) this.#miembros.delete(sala);
    }
    return salidas;
  }

  /** Las salas en las que esta un socket. */
  salasDe(idSocket: string): string[] {
    const salida: string[] = [];
    for (const [sala, dentro] of this.#miembros) if (dentro.has(idSocket)) salida.push(sala);
    return salida;
  }

  /** Los sockets de una sala. */
  miembros(sala: string): string[] { return [...(this.#miembros.get(sala) ?? [])]; }

  /** Quien esta en la sala: las personas (una vez cada una) y cuantas son. */
  presencia(sala: string): Presencia {
    const personas = new Set<string>();
    for (const id of this.miembros(sala)) {
      const persona = this.#personaDe(id);
      if (persona) personas.add(persona);
    }
    return { sala, total: personas.size, personas: [...personas].sort() };
  }
}
