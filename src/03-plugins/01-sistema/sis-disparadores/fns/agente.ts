/**
 * fns/agente.ts (plugin `disparadores`) — la tool «LANZAR AGENTE»: el CONTRATO de lo que se le pide a un agente.
 *
 * DER no lanza procesos ni llama a modelos: el ADAPTADOR lo inyecta el consumidor (en `services.agente` del plugin o
 * en el singleton `servicios`). Los huecos (instrucciones, modelo, comando, cwd y tiempo máximo) los define el
 * consumidor: aquí no hay ningún modelo ni ningún comando por defecto.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { AccionLanzarAgente, AdaptadorLanzarAgente, LanzarAgentePeticion, LanzarAgenteResultado, LoteDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";

/** La petición de la tool: las instrucciones del consumidor, sus huecos y el contexto (la tanda con sus evidencias). */
export function peticionAgente(accion: AccionLanzarAgente, lote: LoteDisparador): LanzarAgentePeticion {
  return {
    instrucciones: accion.instrucciones,
    modelo: accion.modelo,
    comando: accion.comando,
    cwd: accion.cwd,
    tiempoMaximoMs: accion.tiempoMaximoMs,
    contexto: lote,
    extras: accion.extras,
  };
}

/** Lanza el agente con el adaptador del consumidor. Sin adaptador: error claro (no se inventa modelo ni comando). */
export async function lanzarAgente(adaptador: AdaptadorLanzarAgente | null | undefined, peticion: LanzarAgentePeticion): Promise<LanzarAgenteResultado> {
  if (!adaptador) throw new Error("la tool «lanzar-agente» no tiene adaptador: inyecta uno (services.agente del plugin o servicios.vincular(\"agente\", …))");
  return await adaptador(peticion);
}
