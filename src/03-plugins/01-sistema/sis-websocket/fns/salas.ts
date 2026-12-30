/**
 * salas.ts — las SALAS del canal: quien esta dentro de cada una.
 *
 * La presencia se cuenta POR PERSONA, no por pestana: la misma persona con tres pestanas abierta es una persona en
 * la sala (y los tres pestanas siguen recibiendo los avisos de la sala).
 *
 * Cada sala es de UNA empresa: la misma ruta (`notas`) en dos empresas son dos salas, y un aviso de una no llega a
 * la otra.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { Presencia } from "../schemas.ts";

/** Un socket dentro de una sala: la sala, su empresa y la empresa que pidio (con la que se vuelve a comprobar). */
export type EntradaSala = { sala: string; empresa: string; pedida: string | null };

/** La llave de una sala (la empresa y la ruta: la ruta no lleva saltos de linea). */
function llave(sala: string, empresa: string): string { return `${empresa}\n${sala}`; }

/** Las salas del canal: que sockets hay en cada una. */
export class Salas {
  readonly #miembros = new Map<string, Map<string, EntradaSala>>();
  readonly #personaDe: (idSocket: string) => string;

  constructor(personaDe: (idSocket: string) => string) { this.#personaDe = personaDe; }

  /** Entra un socket en una sala (si ya estaba, no se cuenta dos veces). */
  entrar(sala: string, idSocket: string, empresa = "", pedida: string | null = null): void {
    const clave = llave(sala, empresa);
    const dentro = this.#miembros.get(clave) ?? new Map<string, EntradaSala>();
    dentro.set(idSocket, { sala, empresa, pedida });
    this.#miembros.set(clave, dentro);
  }

  /** Sale un socket de una sala. */
  salir(sala: string, idSocket: string, empresa = ""): void {
    const clave = llave(sala, empresa);
    const dentro = this.#miembros.get(clave);
    if (!dentro) return;
    dentro.delete(idSocket);
    if (!dentro.size) this.#miembros.delete(clave);
  }

  /** Sale un socket de todas sus salas (cuando se desconecta) y devuelve por donde salio. */
  salirDe(idSocket: string): EntradaSala[] {
    const salidas = this.entradasDe(idSocket);
    for (const e of salidas) this.salir(e.sala, idSocket, e.empresa);
    return salidas;
  }

  /** Las salas (con su empresa) en las que esta un socket. */
  entradasDe(idSocket: string): EntradaSala[] {
    const salida: EntradaSala[] = [];
    for (const dentro of this.#miembros.values()) {
      const entrada = dentro.get(idSocket);
      if (entrada) salida.push(entrada);
    }
    return salida;
  }

  /** Las salas en las que esta un socket (su nombre). */
  salasDe(idSocket: string): string[] { return this.entradasDe(idSocket).map((e) => e.sala); }

  /** Los sockets de una sala. */
  miembros(sala: string, empresa = ""): string[] { return [...(this.#miembros.get(llave(sala, empresa))?.keys() ?? [])]; }

  /** Quien esta en la sala: las personas (una vez cada una) y cuantas son. */
  presencia(sala: string, empresa = ""): Presencia {
    const personas = new Set<string>();
    for (const id of this.miembros(sala, empresa)) {
      const persona = this.#personaDe(id);
      if (persona) personas.add(persona);
    }
    return { sala, total: personas.size, personas: [...personas].sort() };
  }
}
