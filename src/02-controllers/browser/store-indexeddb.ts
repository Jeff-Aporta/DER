/**
 * ALMACEN con IndexedDB: una base por app (`der-<base>`), un store por tabla y transacciones atómicas.
 *
 * No usa ninguna librería: es el IndexedDB nativo del navegador. La clave de cada fila la arma el motor (los valores
 * de su pk), así que el store no necesita `keyPath` y las filas se guardan tal cual (el POJO en JSON plano).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import type { Almacen, BaseIdb, CtxStorage, FactoryIdb, IdbRequest, IdbTransaction } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";

/** El resultado de una petición de IndexedDB (o su error). */
function pedir<T>(req: IdbRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Error de IndexedDB"));
  });
}

/** El fin de una transacción (o su error). */
function esperarTransaccion(tx: IdbTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error de IndexedDB"));
    tx.onabort = () => reject(tx.error ?? new Error("La transacción se abortó"));
  });
}

/** La fábrica de IndexedDB del entorno (la del navegador; en las pruebas, la del doble en memoria). */
function factory(): FactoryIdb | null {
  const f = (globalThis as { indexedDB?: FactoryIdb }).indexedDB;
  return f ?? null;
}

/** El almacén con IndexedDB: una base por app, un store por tabla y transacciones atómicas por operación. */
export function createIndexedDbStore(base: string): Almacen {
  const name = `der-${base}`;
  let db: BaseIdb | null = null;

  /** Abre la base (creando los stores que falten) y la deja lista. */
  async function openBase(tables: string[]): Promise<BaseIdb> {
    const f = factory();
    if (!f) throw new Error("Este entorno no tiene IndexedDB");
    const existente = await open(f, name, tables, false);
    const faltan = tables.filter((t) => !existente.objectStoreNames.contains(t));
    if (!faltan.length) return existente;
    existente.close();
    // hay que subir la versión para que IndexedDB cree los stores nuevos
    return await open(f, name, tables, true, existente.version + 1);
  }

  return {
    tipo: "indexeddb",
    async abrir(tables: string[]): Promise<void> { db = await openBase(tables); },
    async transaccion<T>(tables: string[], fn: (ctx: CtxStorage) => Promise<T>): Promise<T> {
      const base = db;
      if (!base) throw new Error("El almacén no está abierto: llama a abrir()");
      const tx = base.transaction(tables, "readwrite");
      const end = esperarTransaccion(tx);
      const ctx: CtxStorage = {
        get: (table, key) => pedir(tx.objectStore(table).get(key)).then((f) => f ?? null),
        getAll: (table) => pedir(tx.objectStore(table).getAll()).then((f) => f ?? []),
        put: async (table, key, row) => { await pedir(tx.objectStore(table).put(row, key)); },
        delete: async (table, key) => { await pedir(tx.objectStore(table).delete(key)); },
      };
      try {
        const result = await fn(ctx);
        await end;
        return result;
      } catch (err) {
        // la operación es atómica: si algo falla, la transacción se aborta y no queda nada a medias
        try {
          tx.abort();
        } catch {
          // la transacción ya estaba cerrada
        }
        await end.catch(() => undefined);
        throw err;
      }
    },
    cerrar(): void {
      db?.close();
      db = null;
    },
  };
}

/** Abre la base (con o sin versión) y devuelve la conexión lista. */
function open(
  f: FactoryIdb,
  name: string,
  tables: string[],
  conVersion: boolean,
  version?: number,
): Promise<BaseIdb> {
  return new Promise((resolve, reject) => {
    const req = conVersion && version !== undefined ? f.open(name, version) : f.open(name);
    req.onupgradeneeded = () => {
      const base = req.result;
      for (const t of tables) if (!base.objectStoreNames.contains(t)) base.createObjectStore(t);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("No se pudo abrir la base de datos"));
    req.onblocked = () => reject(new Error("Otra pestaña tiene la base abierta: ciérrala y reintenta"));
  });
}
