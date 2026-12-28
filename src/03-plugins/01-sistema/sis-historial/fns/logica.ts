/**
 * fns/logica.ts (plugin `historial`) — la LÓGICA pura: qué cambió entre dos registros, qué campos nunca se guardan y cómo
 * se filtra una lectura. Sin base de datos.
 *
 * Un campo secreto no se guarda ni tapado: solo se anota su nombre en `omitidos`, para que se sepa que se tocó.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/historial.md
 */
import type { Where } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { esSecreto, normClave, saneaTexto } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { AlcanceHistorial, CambioHistorial, FilaHistorial, FiltrosHistorial, HistorialConfig, ValorLimpio } from "../schemas.ts";
import { HISTORIAL_MAX_PROFUNDIDAD, HISTORIAL_MAX_TEXTO } from "../schemas.ts";

/** El nombre de un campo con sus palabras separadas (`accessToken` → `access_token`). */
function palabras(campo: string): string { return normClave(campo.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z])([A-Z][a-z])/g, "$1_$2")); }

/** Los campos que nunca se guardan de una entidad: los de todas y los suyos. */
export function camposVetados(cfg: HistorialConfig, entidad: string | null | undefined): ReadonlySet<string> {
  return new Set([...cfg.nunca, ...(entidad ? cfg.nuncaPorEntidad[entidad] ?? [] : [])].map(palabras));
}

/** ¿Este campo se calla? Porque su nombre delata un secreto o porque está vetado. */
export function seCalla(campo: string, vetados: ReadonlySet<string>): boolean { return esSecreto(campo) || esSecreto(palabras(campo)) || vetados.has(palabras(campo)); }

/** Un texto que es JSON, ya leído (una columna JSON puede llegar como texto, con secretos dentro). */
function jsonDe(texto: string): object | null {
  if (!/^\s*[[{]/.test(texto)) return null;
  try {
    const v: unknown = JSON.parse(texto);
    return v !== null && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** El mismo valor sin los campos que se callan, a cualquier profundidad, y sus nombres con la ruta (`meta.token`). */
export function limpia(valor: unknown, vetados: ReadonlySet<string>, ruta = "", nivel = 0): ValorLimpio {
  if (valor === undefined || valor === null) return { valor: null, omitidos: [] };
  if (valor instanceof Date) return { valor: valor.toISOString(), omitidos: [] };
  if (typeof valor === "string") {
    const dentro = jsonDe(valor);
    return dentro ? limpia(dentro, vetados, ruta, nivel) : { valor: saneaTexto(valor, HISTORIAL_MAX_TEXTO), omitidos: [] };
  }
  if (typeof valor === "bigint") return { valor: valor.toString(), omitidos: [] };
  if (typeof valor !== "object") return { valor: typeof valor === "function" ? null : valor, omitidos: [] };
  if (nivel >= HISTORIAL_MAX_PROFUNDIDAD) return { valor: "[…]", omitidos: [] };
  const omitidos: string[] = [];
  if (Array.isArray(valor)) {
    const lista = valor.map((v) => {
      const r = limpia(v, vetados, ruta, nivel + 1);
      omitidos.push(...r.omitidos);
      return r.valor;
    });
    return { valor: lista, omitidos: [...new Set(omitidos)] };
  }
  const salida: Record<string, unknown> = {};
  for (const [campo, v] of Object.entries(valor)) {
    const aqui = ruta ? `${ruta}.${campo}` : campo;
    if (seCalla(campo, vetados)) {
      omitidos.push(aqui);
      continue;
    }
    const r = limpia(v, vetados, aqui, nivel + 1);
    salida[campo] = r.valor;
    omitidos.push(...r.omitidos);
  }
  return { valor: salida, omitidos: [...new Set(omitidos)] };
}

/** Un registro limpio (un objeto siempre da un objeto). */
export function registroLimpio(registro: Record<string, unknown>, vetados: ReadonlySet<string>): Record<string, unknown> { return limpia(registro, vetados).valor as Record<string, unknown>; }

/** Lo que cambió: solo los campos distintos. En un alta va todo en `despues`; en una baja, todo en `antes`. */
export function cambioDe(antes: Record<string, unknown> | null | undefined, despues: Record<string, unknown> | null | undefined, vetados: ReadonlySet<string>): CambioHistorial {
  const distintos = [...new Set([...Object.keys(antes ?? {}), ...Object.keys(despues ?? {})])].filter((c) => !antes || !despues || JSON.stringify(antes[c] ?? null) !== JSON.stringify(despues[c] ?? null));
  const parte = (r: Record<string, unknown> | null | undefined): ValorLimpio | null => r ? limpia(Object.fromEntries(distintos.filter((c) => c in r).map((c) => [c, r[c]])), vetados) : null;
  const a = parte(antes);
  const d = parte(despues);
  return { antes: (a?.valor ?? null) as Record<string, unknown> | null, despues: (d?.valor ?? null) as Record<string, unknown> | null, omitidos: [...new Set([...(a?.omitidos ?? []), ...(d?.omitidos ?? [])])] };
}

/** El filtro de una lectura. El alcance se SUMA a lo pedido (`$and`): pedir otra empresa no lo ensancha. */
export function whereDeHistorial(f: FiltrosHistorial, alcance: AlcanceHistorial, app: string | null): Where {
  const y: Record<string, unknown>[] = [];
  const iguales = { iusuario: f.persona, iempresa: f.empresa, iapp: f.app, entidad: f.entidad, entidad_id: f.entidadId, accion: f.accion };
  for (const [campo, v] of Object.entries(iguales)) if (v !== undefined) y.push({ [campo]: v });
  if (f.desde !== undefined) y.push({ fecha: { gte: new Date(f.desde).toISOString() } });
  if (f.hasta !== undefined) y.push({ fecha: { lte: new Date(f.hasta).toISOString() } });
  if (f.cursor !== undefined) y.push({ ihistorial: { lt: f.cursor } });
  if (app !== null) y.push({ iapp: app });
  if (alcance.empresas !== null) y.push({ iempresa: { in: alcance.empresas } });
  return (y.length ? { $and: y } : {}) as Where;
}

/** Una columna JSON leída: según el motor llega como texto o ya abierta. */
function abierto(v: unknown): unknown { return typeof v === "string" ? jsonDe(v) : v ?? null; }

/** Texto o `null`. */
function texto(v: unknown): string | null { return v === null || v === undefined ? null : String(v); }

/** La fila de la tabla como la recibe quien consulta. */
export function filaPublica(f: Record<string, unknown>): FilaHistorial {
  const objeto = (v: unknown): Record<string, unknown> | null => abierto(v) as Record<string, unknown> | null;
  const omitidos = abierto(f["omitidos"]);
  const id = texto(f["iusuario"]);
  return {
    id: String(f["ihistorial"]),
    fecha: new Date(f["fecha"] as string | Date).toISOString(),
    accion: String(f["accion"]),
    actor: id === null ? null : { id, nombre: texto(f["actor_nombre"]), apodo: texto(f["actor_apodo"]), telefono: texto(f["actor_telefono"]) },
    app: texto(f["iapp"]),
    empresa: texto(f["iempresa"]),
    entidad: texto(f["entidad"]),
    entidadId: texto(f["entidad_id"]),
    ip: texto(f["ip"]),
    antes: objeto(f["antes"]),
    despues: objeto(f["despues"]),
    omitidos: Array.isArray(omitidos) ? omitidos.map(String) : [],
    detalle: objeto(f["detalle"]),
  };
}
