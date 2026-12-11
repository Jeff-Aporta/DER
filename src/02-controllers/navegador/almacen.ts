/**
 * ALMACEN con `localStorage`: el RESPALDO del motor cuando el navegador no tiene IndexedDB (o cuando el consumidor lo
 * pide). Todo el estado de la base vive en UNA clave, así que una operación es atómica (un solo `setItem`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { crearAlmacenIndexedDb } from "@Jeff-Aporta/DER/src/02-controllers/navegador/almacen-indexeddb.ts";
import type { Almacen, CtxAlmacen, FabricaIdb, Fila, TipoAlmacen } from "@Jeff-Aporta/DER/src/02-controllers/navegador/schemas.ts";

/** El estado completo de la base en `localStorage`: las tablas (por clave) y la metadata. */
type Estado = { tablas: Record<string, Record<string, Fila>>; meta: Record<string, Fila> };

/** El `localStorage` del entorno (si lo hay). */
function almacenLocal(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** El almacén con `localStorage`: una clave por base y una escritura atómica por operación. */
export function crearAlmacenLocalStorage(base: string): Almacen {
  const clave = `der:${base}:estado`;
  let estado: Estado = { tablas: {}, meta: {} };
  let cola: Promise<unknown> = Promise.resolve();

  /** Lee el estado del `localStorage` (otra pestaña pudo escribir mientras tanto). */
  function cargar(): void {
    const local = almacenLocal();
    if (!local) throw new Error("Este entorno no tiene localStorage");
    const texto = local.getItem(clave);
    if (!texto) {
      estado = { tablas: {}, meta: {} };
      return;
    }
    try {
      const leido = JSON.parse(texto) as Estado;
      estado = { tablas: leido.tablas ?? {}, meta: leido.meta ?? {} };
    } catch {
      estado = { tablas: {}, meta: {} };
    }
  }

  /** Escribe el estado (un solo `setItem`: la operación es atómica). */
  function guardar(): void {
    const local = almacenLocal();
    if (!local) throw new Error("Este entorno no tiene localStorage");
    local.setItem(clave, JSON.stringify(estado));
  }

  /** El contexto de la transacción: opera sobre el estado en memoria. */
  function contexto(): CtxAlmacen {
    return {
      get: (tabla, claveFila) => Promise.resolve(estado.tablas[tabla]?.[claveFila] ?? null),
      getAll: (tabla) => Promise.resolve(Object.values(estado.tablas[tabla] ?? {})),
      put: (tabla, claveFila, fila) => {
        const t = estado.tablas[tabla] ?? (estado.tablas[tabla] = {});
        t[claveFila] = fila;
        return Promise.resolve();
      },
      delete: (tabla, claveFila) => {
        const t = estado.tablas[tabla];
        if (t) delete t[claveFila];
        return Promise.resolve();
      },
    };
  }

  return {
    tipo: "localstorage",
    abrir(): Promise<void> {
      cargar();
      return Promise.resolve();
    },
    async transaccion<T>(_tablas: string[], fn: (ctx: CtxAlmacen) => Promise<T>): Promise<T> {
      const ejecutar = async (): Promise<T> => {
        cargar();
        const antes = structuredClone(estado);
        try {
          const resultado = await fn(contexto());
          guardar();
          return resultado;
        } catch (err) {
          estado = antes;
          throw err;
        }
      };
      const siguiente = cola.then(ejecutar, ejecutar);
      cola = siguiente.then(() => undefined, () => undefined);
      return await siguiente;
    },
    cerrar(): void { cola = Promise.resolve(); },
  };
}

/** ¿El entorno tiene IndexedDB? */
export function hayIndexedDb(): boolean {
  return Boolean((globalThis as { indexedDB?: FabricaIdb }).indexedDB);
}

/** El almacén que pide el consumidor: IndexedDB si lo hay (o si lo pide), `localStorage` si no. */
export function crearAlmacen(base: string, tipo: TipoAlmacen = "auto"): Almacen {
  if (tipo === "indexeddb") return crearAlmacenIndexedDb(base);
  if (tipo === "localstorage") return crearAlmacenLocalStorage(base);
  return hayIndexedDb() ? crearAlmacenIndexedDb(base) : crearAlmacenLocalStorage(base);
}
