/**
 * DOBLE de IndexedDB en memoria (y el `localStorage` de mentira): lo que usan las pruebas del motor de navegador.
 *
 * Es un doble PROPIO (sin `npm`): implementa lo que el motor usa de IndexedDB (abrir la base, crear stores, una
 * transacción de escritura, `get`, `getAll`, `put` y `delete`), con las filas en memoria y las transacciones
 * atómicas (si algo falla, se revierte todo).
 *
 * Las peticiones se resuelven en otra tarea (como el navegador), así que el motor ve el mismo orden asíncrono.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */

/** Una petición de IndexedDB: el resultado, el error y los manejadores. */
class Peticion<T> {
  /** El resultado (lleno cuando la petición se resuelve). */
  result: T = undefined as T;
  /** El error (si lo hubo). */
  error: unknown = null;
  /** Se llama cuando la petición va bien. */
  onsuccess: (() => void) | null = null;
  /** Se llama cuando la petición falla. */
  onerror: (() => void) | null = null;
  #valor: T;
  #error: unknown;

  constructor(valor: T, error: unknown = null) {
    this.#valor = valor;
    this.#error = error;
  }

  /** La petición va bien: se resuelve en otra tarea. */
  resolver(valor?: T): void {
    this.result = valor === undefined ? this.#valor : valor;
    this.error = this.#error;
    setTimeout(() => this.onsuccess?.(), 0);
  }

  /** La petición falla. */
  fallar(error: unknown): void {
    this.error = error;
    setTimeout(() => this.onerror?.(), 0);
  }
}

/** La petición de apertura de la base (con su `onupgradeneeded`). */
class PeticionAbierta extends Peticion<BaseFalsa> {
  /** Se llama cuando hay que crear los stores (la versión cambió o la base es nueva). */
  onupgradeneeded: (() => void) | null = null;
  /** Se llama cuando otra pestaña tiene la base abierta. */
  onblocked: (() => void) | null = null;
}

/** Un store de IndexedDB (las operaciones que usa el motor). */
class StoreFalsa {
  #datos: Map<string, unknown>;
  #tx: TransaccionFalsa;

  constructor(datos: Map<string, unknown>, tx: TransaccionFalsa) {
    this.#datos = datos;
    this.#tx = tx;
  }

  /** Lee una fila por su clave. */
  get(clave: string): Peticion<unknown> {
    const req = new Peticion<unknown>(undefined);
    this.#tx.encolar(() => req.resolver(this.#datos.get(clave)));
    return req;
  }

  /** Todas las filas del store. */
  getAll(): Peticion<unknown[]> {
    const req = new Peticion<unknown[]>([]);
    this.#tx.encolar(() => req.resolver([...this.#datos.values()]));
    return req;
  }

  /** Guarda una fila (con su clave). */
  put(valor: unknown, clave: string): Peticion<string> {
    const req = new Peticion<string>(clave);
    this.#tx.encolar(() => {
      this.#datos.set(clave, valor);
      req.resolver(clave);
    });
    return req;
  }

  /** Borra una fila por su clave. */
  delete(clave: string): Peticion<undefined> {
    const req = new Peticion<undefined>(undefined);
    this.#tx.encolar(() => {
      this.#datos.delete(clave);
      req.resolver();
    });
    return req;
  }
}

/** Una transacción: las escrituras son atómicas (si algo falla, se revierte todo). */
class TransaccionFalsa {
  /** Se llama cuando la transacción termina bien. */
  oncomplete: (() => void) | null = null;
  /** Se llama cuando la transacción falla. */
  onerror: (() => void) | null = null;
  /** Se llama cuando la transacción se aborta. */
  onabort: (() => void) | null = null;
  /** El error que abortó la transacción. */
  error: unknown = null;
  #cola: (() => void)[] = [];
  #datos: Map<string, Map<string, unknown>>;
  #copia: Map<string, Map<string, unknown>>;
  #programada = false;
  #terminada = false;
  #abortada = false;

  constructor(datos: Map<string, Map<string, unknown>>) {
    this.#datos = datos;
    this.#copia = new Map([...datos].map(([k, v]) => [k, new Map(v)]));
  }

  /** El store de una tabla. */
  objectStore(nombre: string): StoreFalsa {
    const datos = this.#datos.get(nombre);
    if (!datos) throw new Error(`NotFoundError: no existe el store "${nombre}"`);
    return new StoreFalsa(datos, this);
  }

  /** Encola una operación (se ejecuta en otra tarea, como en el navegador). */
  encolar(tarea: () => void): void {
    if (this.#abortada || this.#terminada) throw new Error("TransactionInactiveError: la transacción ya no está activa");
    this.#cola.push(tarea);
    this.#programar();
  }

  /** Aborta la transacción (lo que hace el motor cuando una operación falla: no queda nada a medias). */
  abort(): void { this.#abortar(this.error ?? new Error("La transacción se abortó")); }

  /** Programa el vaciado de la cola (una sola vez). */
  #programar(): void {
    if (this.#programada) return;
    this.#programada = true;
    setTimeout(() => this.#drenar(), 0);
  }

  #drenar(): void {
    this.#programada = false;
    const tarea = this.#cola.shift();
    if (!tarea) {
      // no hay nada que hacer: se espera un tick por si el motor encadena otra petición
      setTimeout(() => {
        if (this.#cola.length) {
          this.#programar();
          return;
        }
        this.#terminar();
      }, 0);
      return;
    }
    try {
      tarea();
    } catch (err) {
      this.#abortar(err);
      return;
    }
    this.#programar();
  }

  #terminar(): void {
    if (this.#terminada || this.#abortada) return;
    this.#terminada = true;
    this.oncomplete?.();
  }

  #abortar(error: unknown): void {
    if (this.#abortada || this.#terminada) return;
    this.#abortada = true;
    this.error = error;
    for (const [nombre, datos] of this.#datos) {
      const antes = this.#copia.get(nombre);
      datos.clear();
      if (!antes) continue;
      for (const [k, v] of antes) datos.set(k, v);
    }
    this.onabort?.();
  }
}

/** La base de datos falsa: sus stores y sus transacciones. */
class BaseFalsa {
  /** Los nombres de los stores (con `contains`). */
  readonly objectStoreNames: { contains(nombre: string): boolean };
  /** La versión de la base. */
  version: number;
  #datos: Map<string, Map<string, unknown>>;

  constructor(datos: Map<string, Map<string, unknown>>, version: number) {
    this.#datos = datos;
    this.version = version;
    this.objectStoreNames = { contains: (nombre: string) => this.#datos.has(nombre) };
  }

  /** Crea un store (en la apertura con `onupgradeneeded`). */
  createObjectStore(nombre: string): { get(clave: string): Peticion<unknown>; getAll(): Peticion<unknown[]>; put(valor: unknown, clave: string): Peticion<string>; delete(clave: string): Peticion<undefined> } {
    const datos = this.#datos.get(nombre) ?? new Map<string, unknown>();
    this.#datos.set(nombre, datos);
    return new StoreFalsa(datos, new TransaccionFalsa(this.#datos));
  }

  /** Abre una transacción sobre las tablas dadas. */
  transaction(tablas: string[], _modo: string): TransaccionFalsa {
    const tx = new TransaccionFalsa(this.#datos);
    for (const t of tablas) if (!this.#datos.has(t)) throw new Error(`NotFoundError: no existe el store "${t}"`);
    return tx;
  }

  /** Cierra la base (el doble no lo necesita). */
  close(): void {}
}

/** La fábrica de IndexedDB falsa: una base por nombre (el namespace de cada app). */
export class FabricaIndexedDbFalsa {
  #bases = new Map<string, Map<string, Map<string, unknown>>>();
  #versiones = new Map<string, number>();

  /** Abre (o crea) una base. */
  open(nombre: string, version?: number): PeticionAbierta {
    const req = new PeticionAbierta(new BaseFalsa(new Map(), 1));
    setTimeout(() => {
      const actual = this.#versiones.get(nombre) ?? 0;
      if (version !== undefined && version < actual) {
        req.fallar(new Error("VersionError: la versión es menor que la de la base"));
        return;
      }
      const existia = this.#bases.has(nombre);
      const datos = this.#bases.get(nombre) ?? new Map<string, Map<string, unknown>>();
      this.#bases.set(nombre, datos);
      const base = new BaseFalsa(datos, Math.max(version ?? 1, actual));
      req.result = base;
      if (!existia || (version !== undefined && version > actual)) {
        this.#versiones.set(nombre, base.version);
        req.onupgradeneeded?.();
      }
      req.resolver(base);
    }, 0);
    return req;
  }

  /** Borra la base (lo usan las pruebas para empezar limpio). */
  borrar(nombre: string): void {
    this.#bases.delete(nombre);
    this.#versiones.delete(nombre);
  }
}

/** El `localStorage` de mentira (lo que el navegador da, pero en memoria). */
export class LocalStorageFalso {
  #datos = new Map<string, string>();

  /** El texto de una clave (o `null`). */
  getItem(clave: string): string | null { return this.#datos.get(clave) ?? null; }

  /** Guarda el texto de una clave. */
  setItem(clave: string, valor: string): void { this.#datos.set(clave, valor); }

  /** Borra una clave. */
  removeItem(clave: string): void { this.#datos.delete(clave); }

  /** Borra todo. */
  clear(): void { this.#datos.clear(); }

  /** La clave de una posición. */
  key(pos: number): string | null { return [...this.#datos.keys()][pos] ?? null; }

  /** Cuántas claves hay. */
  get length(): number { return this.#datos.size; }
}
