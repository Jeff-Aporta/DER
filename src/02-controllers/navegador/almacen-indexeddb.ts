/**
 * ALMACEN con IndexedDB: una base por app (`der-<base>`), un store por tabla y transacciones atómicas.
 *
 * No usa ninguna librería: es el IndexedDB nativo del navegador. La clave de cada fila la arma el motor (los valores
 * de su pk), así que el store no necesita `keyPath` y las filas se guardan tal cual (el POJO en JSON plano).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import type { Almacen, BaseIdb, CtxAlmacen, FabricaIdb, PeticionIdb, TransaccionIdb } from "@Jeff-Aporta/DER/src/02-controllers/navegador/schemas.ts";

/** El resultado de una petición de IndexedDB (o su error). */
function pedir<T>(req: PeticionIdb<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Error de IndexedDB"));
  });
}

/** El fin de una transacción (o su error). */
function esperarTransaccion(tx: TransaccionIdb): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Error de IndexedDB"));
    tx.onabort = () => reject(tx.error ?? new Error("La transacción se abortó"));
  });
}

/** La fábrica de IndexedDB del entorno (la del navegador; en las pruebas, la del doble en memoria). */
function fabrica(): FabricaIdb | null {
  const f = (globalThis as { indexedDB?: FabricaIdb }).indexedDB;
  return f ?? null;
}

/** El almacén con IndexedDB: una base por app, un store por tabla y transacciones atómicas por operación. */
export function crearAlmacenIndexedDb(base: string): Almacen {
  const nombre = `der-${base}`;
  let db: BaseIdb | null = null;

  /** Abre la base (creando los stores que falten) y la deja lista. */
  async function abrirBase(tablas: string[]): Promise<BaseIdb> {
    const f = fabrica();
    if (!f) throw new Error("Este entorno no tiene IndexedDB");
    const existente = await abrir(f, nombre, tablas, false);
    const faltan = tablas.filter((t) => !existente.objectStoreNames.contains(t));
    if (!faltan.length) return existente;
    existente.close();
    // hay que subir la versión para que IndexedDB cree los stores nuevos
    return await abrir(f, nombre, tablas, true, existente.version + 1);
  }

  return {
    tipo: "indexeddb",
    async abrir(tablas: string[]): Promise<void> { db = await abrirBase(tablas); },
    async transaccion<T>(tablas: string[], fn: (ctx: CtxAlmacen) => Promise<T>): Promise<T> {
      const base = db;
      if (!base) throw new Error("El almacén no está abierto: llama a abrir()");
      const tx = base.transaction(tablas, "readwrite");
      const fin = esperarTransaccion(tx);
      const ctx: CtxAlmacen = {
        get: (tabla, clave) => pedir(tx.objectStore(tabla).get(clave)).then((f) => f ?? null),
        getAll: (tabla) => pedir(tx.objectStore(tabla).getAll()).then((f) => f ?? []),
        put: async (tabla, clave, fila) => { await pedir(tx.objectStore(tabla).put(fila, clave)); },
        delete: async (tabla, clave) => { await pedir(tx.objectStore(tabla).delete(clave)); },
      };
      try {
        const resultado = await fn(ctx);
        await fin;
        return resultado;
      } catch (err) {
        // la operación es atómica: si algo falla, la transacción se aborta y no queda nada a medias
        try {
          tx.abort();
        } catch {
          // la transacción ya estaba cerrada
        }
        await fin.catch(() => undefined);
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
function abrir(
  f: FabricaIdb,
  nombre: string,
  tablas: string[],
  conVersion: boolean,
  version?: number,
): Promise<BaseIdb> {
  return new Promise((resolve, reject) => {
    const req = conVersion && version !== undefined ? f.open(nombre, version) : f.open(nombre);
    req.onupgradeneeded = () => {
      const base = req.result;
      for (const t of tablas) if (!base.objectStoreNames.contains(t)) base.createObjectStore(t);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("No se pudo abrir la base de datos"));
    req.onblocked = () => reject(new Error("Otra pestaña tiene la base abierta: ciérrala y reintenta"));
  });
}
