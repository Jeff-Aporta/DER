/**
 * fns/flujos.ts (plugin `tks`) — la MAQUINA DE ESTADOS GENERICA: los flujos que declara la app (los pasos, en orden:
 * inicio → n intermedios → fin), el paso en el que esta cada tiquete, las transiciones que el flujo permite, el SLA de
 * cada paso y a quien se asigna al entrar en el.
 *
 * Aqui no hay SQL: la logica habla con la FUENTE que le pasa el server (`FuenteTks`: sus controllers con filas planas).
 *
 * - Un FLUJO es una lista de PASOS. El primero es el inicio y el ultimo el fin.
 * - Un PASO declara su clave (la compara la maquina), su etiqueta, su `slaMin` (los minutos que tiene para
 *   resolverse), a quien se asigna al entrar (`asignacion`) y, si quiere, a que pasos puede saltar (`siguientes`).
 *   Sin `siguientes`, del paso se pasa al siguiente de la lista.
 * - El SLA se materializa en `fhsla` del tiquete: la fecha en la que el paso vence.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { FlujoFila, FlujoInput, FuenteTks, PasoFlujo, Tk } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";
import { EMPRESA_GLOBAL_TK, MS_MINUTO_TK } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-tks/schemas.ts";

/** El nombre de un flujo normalizado: MAYUSCULAS, sin espacios y con _ (asi "Delivery" y "delivery" son el mismo). */
export function normalizaFlujo(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}

/** La clave de un paso normalizada: MAYUSCULAS, sin espacios y con _ ("En camino" = "EN_CAMINO"). */
export function normalizaPaso(v: string): string {
  return v.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 40);
}

/** Los pasos de un flujo (normalizados y en orden); sin pasos, la lista vacia. */
export function pasosDe(flujo: FlujoFila | null): PasoFlujo[] {
  if (!flujo || !Array.isArray(flujo.pasos)) return [];
  return flujo.pasos;
}

/** El paso de una clave (o null si el flujo no lo tiene). */
export function pasoDe(flujo: FlujoFila | null, clave: string): PasoFlujo | null {
  const k = normalizaPaso(clave);
  return pasosDe(flujo).find((p) => normalizaPaso(p.clave) === k) ?? null;
}

/** El primer paso del flujo (el inicio). */
export function pasoInicialDe(pasos: PasoFlujo[]): PasoFlujo | null {
  return pasos.length ? pasos[0]! : null;
}

/** El ultimo paso del flujo (el fin). */
export function pasoFinalDe(pasos: PasoFlujo[]): PasoFlujo | null {
  return pasos.length ? pasos[pasos.length - 1]! : null;
}

/** ¿Este paso es el fin (no se sale de el)? Lo es el ultimo de la lista o el que lo declara `final`. */
export function esFinalDe(pasos: PasoFlujo[], clave: string): boolean {
  const p = pasos.find((x) => normalizaPaso(x.clave) === normalizaPaso(clave));
  if (!p) return false;
  if (p.final === true) return true;
  const ultimo = pasoFinalDe(pasos);
  return ultimo ? normalizaPaso(ultimo.clave) === normalizaPaso(clave) : false;
}

/** A que pasos se puede pasar desde este: los que declara (`siguientes`) o, si no declara, el siguiente de la lista. */
export function siguientesDe(pasos: PasoFlujo[], clave: string): string[] {
  const p = pasos.find((x) => normalizaPaso(x.clave) === normalizaPaso(clave));
  if (!p) return [];
  if (esFinalDe(pasos, clave)) return [];
  if (Array.isArray(p.siguientes) && p.siguientes.length) return p.siguientes.map(normalizaPaso);
  const i = pasos.findIndex((x) => normalizaPaso(x.clave) === normalizaPaso(clave));
  const siguiente = pasos[i + 1];
  return siguiente ? [normalizaPaso(siguiente.clave)] : [];
}

/** Cuando vence el SLA de un paso desde una fecha (null si el paso no tiene SLA). */
export function venceEnDe(paso: PasoFlujo | null, desde: string): string | null {
  if (!paso || !paso.slaMin) return null;
  const base = Date.parse(desde);
  if (Number.isNaN(base)) return null;
  return new Date(base + paso.slaMin * MS_MINUTO_TK).toISOString();
}

/** Normaliza y valida los pasos de un flujo: claves unicas, al menos dos (inicio y fin) y sin saltos a pasos que no existen. */
export function validaPasos(pasos: PasoFlujo[]): PasoFlujo[] {
  if (!Array.isArray(pasos) || pasos.length < 2) throw new ValidationError("Un flujo necesita al menos dos pasos (el inicio y el fin)");
  const vistos = new Set<string>();
  const salida: PasoFlujo[] = [];
  for (const p of pasos) {
    const clave = normalizaPaso(p.clave ?? "");
    if (!clave) throw new ValidationError("Un paso del flujo no tiene clave");
    if (vistos.has(clave)) throw new ValidationError("El paso «" + clave + "» está repetido en el flujo");
    vistos.add(clave);
    salida.push({
      clave,
      etiqueta: (p.etiqueta ?? clave).trim().slice(0, 120),
      ...(p.slaMin ? { slaMin: p.slaMin } : {}),
      ...(p.asignacion ? { asignacion: p.asignacion.trim().slice(0, 120) } : {}),
      ...(Array.isArray(p.siguientes) && p.siguientes.length ? { siguientes: p.siguientes.map(normalizaPaso) } : {}),
      ...(p.final === true ? { final: true } : {}),
    });
  }
  for (const p of salida) {
    for (const s of p.siguientes ?? []) if (!vistos.has(s)) throw new ValidationError("El paso «" + p.clave + "» salta a «" + s + "», que no existe en el flujo");
  }
  return salida;
}

/** Los flujos de la empresa (los declara la app: `cfg.flujos` o `PUT tks/s/flujos/{flujo}`). */
export async function flujosDe(fuente: FuenteTks, iempresa: string | null): Promise<FlujoFila[]> {
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const propias = await fuente.consultarFlujos({ where: { iempresa: empresa }, pageSize: 200 });
  return propias.filter((f) => f.bactivo !== false).sort((a, b) => a.flujo.localeCompare(b.flujo));
}

/** El flujo de la empresa (o null si no lo tiene). */
export async function flujoDe(fuente: FuenteTks, iempresa: string | null, flujo: string): Promise<FlujoFila | null> {
  const clave = normalizaFlujo(flujo);
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const propias = await fuente.consultarFlujos({ where: { iempresa: empresa, flujo: clave }, pageSize: 1 });
  if (propias.length) return propias[0]!;
  const globales = await fuente.consultarFlujos({ where: { iempresa: "*", flujo: clave }, pageSize: 1 });
  return globales.length ? globales[0]! : null;
}

/** Define o cambia un flujo de la empresa (declarativo, sin codigo). */
export async function definirFlujo(fuente: FuenteTks, iempresa: string | null, flujo: string, input: FlujoInput): Promise<FlujoFila> {
  const clave = normalizaFlujo(flujo);
  if (!clave) throw new ValidationError("El flujo no tiene nombre");
  const empresa = iempresa ?? EMPRESA_GLOBAL_TK;
  const previo = await fuente.leerFlujo({ iempresa: empresa, flujo: clave });
  const pasos = validaPasos(input.pasos ?? []);
  return fuente.guardarFlujo({ iempresa: empresa, flujo: clave }, { nombre: input.nombre, descripcion: input.descripcion ?? previo?.descripcion ?? null, pasos, bactivo: input.bactivo ?? previo?.bactivo ?? true, fhcre: previo?.fhcre ?? fuente.ahora(), fhact: previo ? fuente.ahora() : null });
}

/** Completa un tiquete con los datos de su flujo (el paso en el que entra y cuando vence su SLA). */
export async function completaPasoDeFlujo(fuente: FuenteTks, iempresa: string | null, tk: Tk): Promise<Partial<Tk>> {
  if (!tk.flujo) return {};
  const definicion = await flujoDe(fuente, iempresa, tk.flujo);
  if (!definicion) throw new ValidationError("La empresa no tiene el flujo «" + tk.flujo + "»");
  const pasos = pasosDe(definicion);
  const inicial = pasoInicialDe(pasos);
  if (!inicial) throw new ValidationError("El flujo «" + definicion.flujo + "» no tiene pasos");
  const elegido = tk.paso ? pasoDe(definicion, tk.paso) : inicial;
  if (!elegido) throw new ValidationError("El flujo «" + definicion.flujo + "» no tiene el paso «" + (tk.paso ?? "") + "»");
  const paso = normalizaPaso(elegido.clave);
  const cambios: Partial<Tk> = { flujo: normalizaFlujo(tk.flujo ?? ""), paso, estado: paso, fhsla: venceEnDe(elegido, fuente.ahora()) };
  if (!tk.iusuarioAsignado && elegido.asignacion) cambios.iusuarioAsignado = elegido.asignacion;
  return cambios;
}
