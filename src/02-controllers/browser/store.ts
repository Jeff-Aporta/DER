/**
 * ALMACEN con `localStorage`: el RESPALDO del motor cuando el navegador no tiene IndexedDB (o cuando el consumidor lo
 * pide). Todo el estado de la base vive en UNA clave, así que una operación es atómica (un solo `setItem`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { createIndexedDbStore } from "@Jeff-Aporta/DER/src/02-controllers/browser/store-indexeddb.ts";
import type { Almacen, CtxStorage, StateStorage, FactoryIdb, TipoStorage } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";

/** El `localStorage` del entorno (si lo hay). */
function storageLocal(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** El almacén con `localStorage`: una clave por base y una escritura atómica por operación. */
function createStorageLocalStorage(base: string): Almacen {
  const key = `der:${base}:estado`;
  let state: StateStorage = { tablas: {}, meta: {} };
  let queue: Promise<unknown> = Promise.resolve();

  /** Lee el estado del `localStorage` (otra pestaña pudo escribir mientras tanto). */
  function load(): void {
    const local = storageLocal();
    if (!local) throw new Error("Este entorno no tiene localStorage");
    const text = local.getItem(key);
    if (!text) {
      state = { tablas: {}, meta: {} };
      return;
    }
    try {
      const leido = JSON.parse(text) as StateStorage;
      state = { tablas: leido.tablas ?? {}, meta: leido.meta ?? {} };
    } catch {
      state = { tablas: {}, meta: {} };
    }
  }

  /** Escribe el estado (un solo `setItem`: la operación es atómica). */
  function save(): void {
    const local = storageLocal();
    if (!local) throw new Error("Este entorno no tiene localStorage");
    local.setItem(key, JSON.stringify(state));
  }

  /** El contexto de la transacción: opera sobre el estado en memoria. */
  function context(): CtxStorage {
    return {
      get: (table, keyRow) => Promise.resolve(state.tablas[table]?.[keyRow] ?? null),
      getAll: (table) => Promise.resolve(Object.values(state.tablas[table] ?? {})),
      put: (table, keyRow, row) => {
        const t = state.tablas[table] ?? (state.tablas[table] = {});
        t[keyRow] = row;
        return Promise.resolve();
      },
      delete: (table, keyRow) => {
        const t = state.tablas[table];
        if (t) delete t[keyRow];
        return Promise.resolve();
      },
    };
  }

  return {
    tipo: "localstorage",
    abrir(): Promise<void> {
      load();
      return Promise.resolve();
    },
    async transaccion<T>(_tables: string[], fn: (ctx: CtxStorage) => Promise<T>): Promise<T> {
      const execute = async (): Promise<T> => {
        load();
        const antes = structuredClone(state);
        try {
          const result = await fn(context());
          save();
          return result;
        } catch (err) {
          state = antes;
          throw err;
        }
      };
      const siguiente = queue.then(execute, execute);
      queue = siguiente.then(() => undefined, () => undefined);
      return await siguiente;
    },
    cerrar(): void { queue = Promise.resolve(); },
  };
}

/** ¿El entorno tiene IndexedDB? */
function hayIndexedDb(): boolean { return Boolean((globalThis as { indexedDB?: FactoryIdb }).indexedDB); }

/** El almacén que pide el consumidor: IndexedDB si lo hay (o si lo pide), `localStorage` si no. */
export function createStore(base: string, tipo: TipoStorage = "auto"): Almacen {
  if (tipo === "indexeddb") return createIndexedDbStore(base);
  if (tipo === "localstorage") return createStorageLocalStorage(base);
  return hayIndexedDb() ? createIndexedDbStore(base) : createStorageLocalStorage(base);
}
