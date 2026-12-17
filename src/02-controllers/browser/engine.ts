/**
 * MOTOR DE NAVEGADOR: el motor de datos del navegador. CRUD por entidad, consultas (filtros, orden y paginación),
 * secuencias con el MISMO formato que el servidor, caducidad opcional (por tabla o por fila) con purga, aislamiento por
 * nombre de base y migración cuando cambia el schema.
 *
 * ```ts
 * const motor = createBrowserEngine({ base: "admin-eats", entidades: [PedidosEntity] });
 * await motor.abrir();
 * const pedido = await motor.insertar("pedidos", { cliente: "Ana" });   // numero: "P-0001"
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { sequenceOf } from "@Jeff-Aporta/DER/src/00-common/sequences.ts";
import { columnsOfListing, schemaMeta } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import { createStore } from "@Jeff-Aporta/DER/src/02-controllers/browser/store.ts";
import { matchesWhere, normalizeOrder, sortRows, paginateRows, selectFields, validateWhere } from "@Jeff-Aporta/DER/src/02-controllers/browser/query.ts";
import { nextSequence } from "@Jeff-Aporta/DER/src/02-controllers/browser/sequences.ts";
import { TABLE_EXPIRY, TABLE_META, TABLE_SEQUENCES } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";
import type { Almacen, ConsultaNavegador, CtxAlmacen, EntidadNavegador, EntidadResuelta, Fila, ExpiryOptions, EngineOptions, ValorPk } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";

/** La huella de un texto (FNV-1a de 32 bits): cambia si cambia el schema (no es criptográfica: sólo detecta cambios). */
export function fingerprintOf(texto: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** El motor de datos del navegador: CRUD por entidad, consultas, secuencias, caducidad y migración. */
export class BrowserEngine {
  /** El nombre de la base: el namespace (cada app tiene el suyo; dos apps no se pisan). */
  readonly base: string;
  /** Las entidades del motor, por plural. */
  readonly entidades: Map<string, EntidadResuelta>;
  /** El almacén donde viven los datos. */
  readonly almacen: Almacen;
  /** La versión del esquema (si cambia, el motor migra las filas). */
  readonly version: number;
  /** La caducidad (por tabla y por fila). */
  readonly caducidad: ExpiryOptions;
  /** El reloj del motor (los tests lo cambian). */
  readonly ahora: () => number;

  constructor(opts: EngineOptions) {
    if (!opts.base) throw new Error("El motor necesita un nombre de base (el namespace de la app)");
    this.base = opts.base;
    this.version = opts.version ?? 1;
    this.caducidad = opts.caducidad ?? {};
    this.ahora = opts.ahora ?? (() => Date.now());
    this.almacen = createStore(opts.base, opts.almacen ?? "auto");
    this.entidades = new Map();
    for (const e of opts.entidades) {
      const r = resolverEntidad(e);
      if (this.entidades.has(r.plural)) throw new Error(`Dos entidades con el mismo plural "${r.plural}"`);
      this.entidades.set(r.plural, r);
    }
  }

  /** Abre el almacén, migra el esquema si cambió y purga lo caducado. */
  async abrir(): Promise<void> {
    const tablas = [...this.entidades.keys(), TABLE_SEQUENCES, TABLE_EXPIRY, TABLE_META];
    await this.almacen.abrir(tablas);
    await this.#migrar();
    await this.purgar();
  }

  /** Cierra el almacén (los datos quedan guardados). */
  cerrar(): void { this.almacen.cerrar(); }

  /** Inserta una fila (completa las secuencias que no vengan y los valores por defecto). */
  async insertar(plural: string, fila: Fila): Promise<Fila> {
    const ent = this.#entidad(plural);
    return await this.almacen.transaccion([plural, TABLE_SEQUENCES, TABLE_EXPIRY], async (ctx) => {
      const completa = await this.#completar(ctx, ent, fila);
      const clave = claveDe(ent, completa);
      await ctx.put(plural, clave, completa);
      await this.#anotarCaducidad(ctx, ent, clave, completa);
      return completa;
    });
  }

  /** Inserta varias filas (una por una: cada alta es su propia transacción atómica). */
  async insertarVarios(plural: string, filas: Fila[]): Promise<Fila[]> {
    const salida: Fila[] = [];
    for (const f of filas) salida.push(await this.insertar(plural, f));
    return salida;
  }

  /** La fila de una pk (o `null` si no está o si caducó). */
  async obtener(plural: string, pk: ValorPk | ValorPk[]): Promise<Fila | null> {
    const ent = this.#entidad(plural);
    const clave = claveDeValores(valoresDePk(ent, pk));
    const fila = await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const guardada = await ctx.get(plural, clave);
      if (!guardada) return null;
      const anotacion = await ctx.get(TABLE_EXPIRY, `${plural}|${clave}`);
      if (!anotacion) return guardada;
      const vence = typeof anotacion["vence"] === "number" ? anotacion["vence"] : 0;
      return vence <= this.ahora() ? null : guardada;
    });
    return fila;
  }

  /** Cambia una fila (la pk no cambia) y devuelve la nueva (o `null` si no estaba). */
  async actualizar(plural: string, pk: ValorPk | ValorPk[], cambios: Fila): Promise<Fila | null> {
    const ent = this.#entidad(plural);
    const clave = claveDeValores(valoresDePk(ent, pk));
    return await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const actual = await ctx.get(plural, clave);
      if (!actual) return null;
      const nueva: Fila = { ...actual };
      for (const [k, v] of Object.entries(cambios)) {
        if (ent.meta.pks.includes(k)) continue;
        if (!ent.meta.isColumn(k)) throw new Error(`"${k}" no es una columna de "${plural}"`);
        nueva[k] = v;
      }
      await ctx.put(plural, clave, nueva);
      await this.#anotarCaducidad(ctx, ent, clave, nueva);
      return nueva;
    });
  }

  /** Borra una fila (y su caducidad) y dice si estaba. */
  async eliminar(plural: string, pk: ValorPk | ValorPk[]): Promise<boolean> {
    const ent = this.#entidad(plural);
    const clave = claveDeValores(valoresDePk(ent, pk));
    return await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const actual = await ctx.get(plural, clave);
      if (!actual) return false;
      await ctx.delete(plural, clave);
      await ctx.delete(TABLE_EXPIRY, `${plural}|${clave}`);
      return true;
    });
  }

  /** Vacía una tabla (sus filas y su caducidad) y dice cuántas quitó. */
  async limpiar(plural: string): Promise<number> {
    const ent = this.#entidad(plural);
    return await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const filas = await ctx.getAll(plural);
      for (const f of filas) await ctx.delete(plural, claveDe(ent, f));
      const caducidades = await ctx.getAll(TABLE_EXPIRY);
      for (const c of caducidades) {
        if (c["tabla"] !== plural) continue;
        const clave = typeof c["clave"] === "string" ? c["clave"] : "";
        if (!clave) continue;
        await ctx.delete(TABLE_EXPIRY, `${plural}|${clave}`);
      }
      return filas.length;
    });
  }

  /** La lista de una entidad (las columnas que marcan `listar`, como el `list()` del servidor). */
  async listar(plural: string): Promise<Fila[]> {
    const ent = this.#entidad(plural);
    const filas = await this.#filasVivas(plural);
    return filas.map((f) => projectar(f, ent.listFields));
  }

  /** La consulta de una entidad (filtros, selección, orden y paginación: lo de `query.ts`). */
  async consultar(plural: string, consulta: ConsultaNavegador = {}): Promise<Fila[]> {
    const ent = this.#entidad(plural);
    if (consulta.page !== undefined && (!Number.isInteger(consulta.page) || consulta.page < 1)) throw new Error("page debe ser un entero >= 1");
    if (consulta.pageSize !== undefined && (!Number.isInteger(consulta.pageSize) || consulta.pageSize < 1)) throw new Error("pageSize debe ser un entero >= 1");
    const tam = consulta.pageSize ?? ent.pageSize;
    if (tam > ent.maxPageSize) throw new Error(`pageSize no puede superar ${ent.maxPageSize}`);
    validateWhere(ent, consulta.where);
    for (const c of consulta.select ?? []) {
      if (!ent.meta.isColumn(c)) throw new Error(`"${c}" no es una columna de "${plural}"`);
    }
    const filas = (await this.#filasVivas(plural)).filter((f) => matchesWhere(f, consulta.where));
    const ordenadas = sortRows(filas, normalizeOrder(consulta.orderBy));
    return selectFields(paginateRows(ordenadas, consulta.page ?? 1, tam), consulta.select);
  }

  /** Purga las filas caducadas y dice cuántas quitó. */
  async purgar(): Promise<number> {
    const ahora = this.ahora();
    const tablas = [...this.entidades.keys()];
    if (!tablas.length) return 0;
    return await this.almacen.transaccion([...tablas, TABLE_EXPIRY], async (ctx) => {
      const caducidades = await ctx.getAll(TABLE_EXPIRY);
      let quitadas = 0;
      for (const c of caducidades) {
        const vence = typeof c["vence"] === "number" ? c["vence"] : 0;
        if (vence > ahora) continue;
        const tabla = typeof c["tabla"] === "string" ? c["tabla"] : "";
        const clave = typeof c["clave"] === "string" ? c["clave"] : "";
        if (!tabla || !clave || !this.entidades.has(tabla)) continue;
        await ctx.delete(tabla, clave);
        await ctx.delete(TABLE_EXPIRY, `${tabla}|${clave}`);
        quitadas++;
      }
      return quitadas;
    });
  }

  /** Los contadores de las secuencias (para inspección y pruebas). */
  async contadores(): Promise<Record<string, number>> {
    return await this.almacen.transaccion([TABLE_SEQUENCES], async (ctx) => {
      const filas = await ctx.getAll(TABLE_SEQUENCES);
      const salida: Record<string, number> = {};
      for (const f of filas) {
        if (typeof f["clave"] !== "string") continue;
        salida[f["clave"]] = typeof f["n"] === "number" ? f["n"] : 0;
      }
      return salida;
    });
  }

  /** La entidad del motor (o error si no existe). */
  #entidad(plural: string): EntidadResuelta {
    const ent = this.entidades.get(plural);
    if (!ent) throw new Error(`El motor no tiene la entidad "${plural}" (las que tiene: ${[...this.entidades.keys()].join(", ") || "ninguna"})`);
    return ent;
  }

  /** Completa una fila: los valores por defecto y las secuencias que no vienen. */
  async #completar(ctx: CtxAlmacen, ent: EntidadResuelta, fila: Fila): Promise<Fila> {
    const completa: Fila = { ...fila };
    for (const campo of ent.meta.persisted) {
      const def = ent.meta.column(campo);
      if (completa[campo] === undefined && def.default !== undefined) completa[campo] = def.default;
    }
    for (const campo of ent.meta.persisted) {
      const def = sequenceOf(campo, ent.meta.column(campo));
      if (!def) continue;
      if (completa[campo] !== null && completa[campo] !== undefined) continue;
      completa[campo] = await nextSequence(ctx, ent.plural, campo, def, completa);
    }
    return completa;
  }

  /** Anota cuándo caduca la fila (si hay caducidad para ella). */
  async #anotarCaducidad(ctx: CtxAlmacen, ent: EntidadResuelta, clave: string, fila: Fila): Promise<void> {
    const porFila = this.caducidad.porFila?.(ent.plural, fila);
    const ms = this.caducidad.tablas?.[ent.plural];
    const vence = porFila ?? (ms === undefined ? null : this.ahora() + ms);
    if (vence === null) return;
    await ctx.put(TABLE_EXPIRY, `${ent.plural}|${clave}`, { tabla: ent.plural, clave, vence });
  }

  /** Las filas de una entidad que no han caducado. */
  async #filasVivas(plural: string): Promise<Fila[]> {
    const ent = this.#entidad(plural);
    const filas = await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const todas = await ctx.getAll(plural);
      const caducidades = await ctx.getAll(TABLE_EXPIRY);
      const vencidas = new Set<string>();
      const ahora = this.ahora();
      for (const c of caducidades) {
        if (typeof c["tabla"] !== "string" || c["tabla"] !== plural) continue;
        const vence = typeof c["vence"] === "number" ? c["vence"] : 0;
        if (vence > ahora) continue;
        if (typeof c["clave"] === "string") vencidas.add(c["clave"]);
      }
      return todas.filter((f) => !vencidas.has(claveDe(ent, f)));
    });
    return filas;
  }

  /** Migra el esquema: si la huella cambió, cada fila gana las columnas nuevas (y conserva las suyas). */
  async #migrar(): Promise<void> {
    const huella = this.#huella();
    const tablas = [...this.entidades.keys(), TABLE_META];
    await this.almacen.transaccion(tablas, async (ctx) => {
      const guardado = await ctx.get(TABLE_META, "esquema");
      if (guardado && guardado["huella"] === huella) return;
      for (const ent of this.entidades.values()) {
        const filas = await ctx.getAll(ent.plural);
        for (const fila of filas) {
          const nueva: Fila = { ...fila };
          let cambio = false;
          for (const campo of ent.meta.persisted) {
            if (campo in nueva) continue;
            nueva[campo] = null;
            cambio = true;
          }
          if (!cambio) continue;
          await ctx.put(ent.plural, claveDe(ent, nueva), nueva);
        }
      }
      await ctx.put(TABLE_META, "esquema", { huella, version: this.version });
    });
  }

  /** La huella del esquema: cambia si cambia una columna, su tipo o sus banderas. */
  #huella(): string {
    const partes: string[] = [];
    for (const ent of [...this.entidades.values()].sort((a, b) => a.plural.localeCompare(b.plural))) {
      const columnas = ent.meta.persisted.map((c) => {
        const def = ent.meta.column(c);
        return `${c}:${def.type}:${def.pk ? "pk" : ""}${def.sequence ? "seq" : ""}${def.listar ? "listar" : ""}`;
      });
      partes.push(`${ent.plural}[${ent.meta.pks.join(",")}](${columnas.join(";")})`);
    }
    return `${this.version}-${fingerprintOf(partes.join("|"))}`;
  }
}

/** La entidad ya resuelta (con su metadata, sus campos de lista y sus límites de página). */
function resolverEntidad(e: EntidadNavegador): EntidadResuelta {
  const schema = e.schema ?? e.pojo?.schema;
  if (!schema) throw new Error(`La entidad "${e.plural}" no trae schema`);
  const meta = schemaMeta(schema);
  return {
    plural: e.plural,
    singular: e.singular ?? e.plural,
    name: e.name ?? e.singular ?? e.plural,
    meta,
    listFields: e.listFields ?? columnsOfListing(meta),
    pageSize: e.pageSize ?? 50,
    maxPageSize: e.maxPageSize ?? 1000,
  };
}

/** La clave de una fila: los valores de su pk (en el orden del schema). */
function claveDe(ent: EntidadResuelta, fila: Fila): string {
  return claveDeValores(ent.meta.pks.map((k) => (fila[k] ?? null) as ValorPk));
}

/** La clave de unos valores de pk. */
function claveDeValores(valores: ValorPk[]): string { return JSON.stringify(valores); }

/** Los valores de la pk que pide el consumidor (uno o varios). */
function valoresDePk(ent: EntidadResuelta, pk: ValorPk | ValorPk[]): ValorPk[] {
  const lista = Array.isArray(pk) ? pk : [pk];
  if (lista.length !== ent.meta.pks.length) throw new Error(`"${ent.plural}" tiene ${ent.meta.pks.length} pks y se pasaron ${lista.length}`);
  return lista;
}

/** La fila con sólo las columnas pedidas. */
function projectar(fila: Fila, campos: string[]): Fila {
  const out: Fila = {};
  for (const c of campos) out[c] = fila[c] ?? null;
  return out;
}

/** El motor de datos del navegador: el CRUD por entidad con las mismas entidades y schemas que el servidor. */
export function createBrowserEngine(opts: EngineOptions): BrowserEngine { return new BrowserEngine(opts); }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `fingerprintOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const huellaDe = fingerprintOf;
