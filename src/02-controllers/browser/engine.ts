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
import type { Almacen, QueryNavegador, CtxStorage, EntityNavegador, EntityResolved, Row, ExpiryOptions, EngineOptions, ValuePk } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";

/** La huella de un texto (FNV-1a de 32 bits): cambia si cambia el schema (no es criptográfica: sólo detecta cambios). */
export function fingerprintOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** El motor de datos del navegador: CRUD por entidad, consultas, secuencias, caducidad y migración. */
export class BrowserEngine {
  /** El nombre de la base: el namespace (cada app tiene el suyo; dos apps no se pisan). */
  readonly base: string;
  /** Las entidades del motor, por plural. */
  readonly entidades: Map<string, EntityResolved>;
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
      const r = resolveEntity(e);
      if (this.entidades.has(r.plural)) throw new Error(`Dos entidades con el mismo plural "${r.plural}"`);
      this.entidades.set(r.plural, r);
    }
  }

  /** Abre el almacén, migra el esquema si cambió y purga lo caducado. */
  async abrir(): Promise<void> {
    const tables = [...this.entidades.keys(), TABLE_SEQUENCES, TABLE_EXPIRY, TABLE_META];
    await this.almacen.abrir(tables);
    await this.#migrar();
    await this.purgar();
  }

  /** Cierra el almacén (los datos quedan guardados). */
  cerrar(): void { this.almacen.cerrar(); }

  /** Inserta una fila (completa las secuencias que no vengan y los valores por defecto). */
  async insertar(plural: string, row: Row): Promise<Row> {
    const ent = this.#entidad(plural);
    return await this.almacen.transaccion([plural, TABLE_SEQUENCES, TABLE_EXPIRY], async (ctx) => {
      const complete = await this.#completar(ctx, ent, row);
      const key = keyOf(ent, complete);
      await ctx.put(plural, key, complete);
      await this.#anotarCaducidad(ctx, ent, key, complete);
      return complete;
    });
  }

  /** Inserta varias filas (una por una: cada alta es su propia transacción atómica). */
  async insertarVarios(plural: string, rows: Row[]): Promise<Row[]> {
    const salida: Row[] = [];
    for (const f of rows) salida.push(await this.insertar(plural, f));
    return salida;
  }

  /** La fila de una pk (o `null` si no está o si caducó). */
  async obtener(plural: string, pk: ValuePk | ValuePk[]): Promise<Row | null> {
    const ent = this.#entidad(plural);
    const key = keyOfValues(valuesOfPk(ent, pk));
    const row = await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const guardada = await ctx.get(plural, key);
      if (!guardada) return null;
      const annotation = await ctx.get(TABLE_EXPIRY, `${plural}|${key}`);
      if (!annotation) return guardada;
      const vence = typeof annotation["vence"] === "number" ? annotation["vence"] : 0;
      return vence <= this.ahora() ? null : guardada;
    });
    return row;
  }

  /** Cambia una fila (la pk no cambia) y devuelve la nueva (o `null` si no estaba). */
  async actualizar(plural: string, pk: ValuePk | ValuePk[], changes: Row): Promise<Row | null> {
    const ent = this.#entidad(plural);
    const key = keyOfValues(valuesOfPk(ent, pk));
    return await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const actual = await ctx.get(plural, key);
      if (!actual) return null;
      const nueva: Row = { ...actual };
      for (const [k, v] of Object.entries(changes)) {
        if (ent.meta.pks.includes(k)) continue;
        if (!ent.meta.isColumn(k)) throw new Error(`"${k}" no es una columna de "${plural}"`);
        nueva[k] = v;
      }
      await ctx.put(plural, key, nueva);
      await this.#anotarCaducidad(ctx, ent, key, nueva);
      return nueva;
    });
  }

  /** Borra una fila (y su caducidad) y dice si estaba. */
  async eliminar(plural: string, pk: ValuePk | ValuePk[]): Promise<boolean> {
    const ent = this.#entidad(plural);
    const key = keyOfValues(valuesOfPk(ent, pk));
    return await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const actual = await ctx.get(plural, key);
      if (!actual) return false;
      await ctx.delete(plural, key);
      await ctx.delete(TABLE_EXPIRY, `${plural}|${key}`);
      return true;
    });
  }

  /** Vacía una tabla (sus filas y su caducidad) y dice cuántas quitó. */
  async limpiar(plural: string): Promise<number> {
    const ent = this.#entidad(plural);
    return await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
      const rows = await ctx.getAll(plural);
      for (const f of rows) await ctx.delete(plural, keyOf(ent, f));
      const caducidades = await ctx.getAll(TABLE_EXPIRY);
      for (const c of caducidades) {
        if (c["tabla"] !== plural) continue;
        const key = typeof c["clave"] === "string" ? c["clave"] : "";
        if (!key) continue;
        await ctx.delete(TABLE_EXPIRY, `${plural}|${key}`);
      }
      return rows.length;
    });
  }

  /** La lista de una entidad (las columnas que marcan `listar`, como el `list()` del servidor). */
  async listar(plural: string): Promise<Row[]> {
    const ent = this.#entidad(plural);
    const rows = await this.#filasVivas(plural);
    return rows.map((f) => projectar(f, ent.listFields));
  }

  /** La consulta de una entidad (filtros, selección, orden y paginación: lo de `query.ts`). */
  async consultar(plural: string, query: QueryNavegador = {}): Promise<Row[]> {
    const ent = this.#entidad(plural);
    if (query.page !== undefined && (!Number.isInteger(query.page) || query.page < 1)) throw new Error("page debe ser un entero >= 1");
    if (query.pageSize !== undefined && (!Number.isInteger(query.pageSize) || query.pageSize < 1)) throw new Error("pageSize debe ser un entero >= 1");
    const tam = query.pageSize ?? ent.pageSize;
    if (tam > ent.maxPageSize) throw new Error(`pageSize no puede superar ${ent.maxPageSize}`);
    validateWhere(ent, query.where);
    for (const c of query.select ?? []) {
      if (!ent.meta.isColumn(c)) throw new Error(`"${c}" no es una columna de "${plural}"`);
    }
    const rows = (await this.#filasVivas(plural)).filter((f) => matchesWhere(f, query.where));
    const ordenadas = sortRows(rows, normalizeOrder(query.orderBy));
    return selectFields(paginateRows(ordenadas, query.page ?? 1, tam), query.select);
  }

  /** Purga las filas caducadas y dice cuántas quitó. */
  async purgar(): Promise<number> {
    const ahora = this.ahora();
    const tables = [...this.entidades.keys()];
    if (!tables.length) return 0;
    return await this.almacen.transaccion([...tables, TABLE_EXPIRY], async (ctx) => {
      const caducidades = await ctx.getAll(TABLE_EXPIRY);
      let quitadas = 0;
      for (const c of caducidades) {
        const vence = typeof c["vence"] === "number" ? c["vence"] : 0;
        if (vence > ahora) continue;
        const table = typeof c["tabla"] === "string" ? c["tabla"] : "";
        const key = typeof c["clave"] === "string" ? c["clave"] : "";
        if (!table || !key || !this.entidades.has(table)) continue;
        await ctx.delete(table, key);
        await ctx.delete(TABLE_EXPIRY, `${table}|${key}`);
        quitadas++;
      }
      return quitadas;
    });
  }

  /** Los contadores de las secuencias (para inspección y pruebas). */
  async contadores(): Promise<Record<string, number>> {
    return await this.almacen.transaccion([TABLE_SEQUENCES], async (ctx) => {
      const rows = await ctx.getAll(TABLE_SEQUENCES);
      const salida: Record<string, number> = {};
      for (const f of rows) {
        if (typeof f["clave"] !== "string") continue;
        salida[f["clave"]] = typeof f["n"] === "number" ? f["n"] : 0;
      }
      return salida;
    });
  }

  /** La entidad del motor (o error si no existe). */
  #entidad(plural: string): EntityResolved {
    const ent = this.entidades.get(plural);
    if (!ent) throw new Error(`El motor no tiene la entidad "${plural}" (las que tiene: ${[...this.entidades.keys()].join(", ") || "ninguna"})`);
    return ent;
  }

  /** Completa una fila: los valores por defecto y las secuencias que no vienen. */
  async #completar(ctx: CtxStorage, ent: EntityResolved, row: Row): Promise<Row> {
    const complete: Row = { ...row };
    for (const campo of ent.meta.persisted) {
      const def = ent.meta.column(campo);
      if (complete[campo] === undefined && def.default !== undefined) complete[campo] = def.default;
    }
    for (const campo of ent.meta.persisted) {
      const def = sequenceOf(campo, ent.meta.column(campo));
      if (!def) continue;
      if (complete[campo] !== null && complete[campo] !== undefined) continue;
      complete[campo] = await nextSequence(ctx, ent.plural, campo, def, complete);
    }
    return complete;
  }

  /** Anota cuándo caduca la fila (si hay caducidad para ella). */
  async #anotarCaducidad(ctx: CtxStorage, ent: EntityResolved, key: string, row: Row): Promise<void> {
    const porRow = this.caducidad.porFila?.(ent.plural, row);
    const ms = this.caducidad.tablas?.[ent.plural];
    const vence = porRow ?? (ms === undefined ? null : this.ahora() + ms);
    if (vence === null) return;
    await ctx.put(TABLE_EXPIRY, `${ent.plural}|${key}`, { tabla: ent.plural, clave: key, vence });
  }

  /** Las filas de una entidad que no han caducado. */
  async #filasVivas(plural: string): Promise<Row[]> {
    const ent = this.#entidad(plural);
    const rows = await this.almacen.transaccion([plural, TABLE_EXPIRY], async (ctx) => {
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
      return todas.filter((f) => !vencidas.has(keyOf(ent, f)));
    });
    return rows;
  }

  /** Migra el esquema: si la huella cambió, cada fila gana las columnas nuevas (y conserva las suyas). */
  async #migrar(): Promise<void> {
    const huella = this.#huella();
    const tables = [...this.entidades.keys(), TABLE_META];
    await this.almacen.transaccion(tables, async (ctx) => {
      const save = await ctx.get(TABLE_META, "esquema");
      if (save && save["huella"] === huella) return;
      for (const ent of this.entidades.values()) {
        const rows = await ctx.getAll(ent.plural);
        for (const row of rows) {
          const nueva: Row = { ...row };
          let change = false;
          for (const field of ent.meta.persisted) {
            if (field in nueva) continue;
            nueva[field] = null;
            change = true;
          }
          if (!change) continue;
          await ctx.put(ent.plural, keyOf(ent, nueva), nueva);
        }
      }
      await ctx.put(TABLE_META, "esquema", { huella, version: this.version });
    });
  }

  /** La huella del esquema: cambia si cambia una columna, su tipo o sus banderas. */
  #huella(): string {
    const parts: string[] = [];
    for (const ent of [...this.entidades.values()].sort((a, b) => a.plural.localeCompare(b.plural))) {
      const columns = ent.meta.persisted.map((c) => {
        const def = ent.meta.column(c);
        return `${c}:${def.type}:${def.pk ? "pk" : ""}${def.sequence ? "seq" : ""}${def.listar ? "listar" : ""}`;
      });
      parts.push(`${ent.plural}[${ent.meta.pks.join(",")}](${columns.join(";")})`);
    }
    return `${this.version}-${fingerprintOf(parts.join("|"))}`;
  }
}

/** La entidad ya resuelta (con su metadata, sus campos de lista y sus límites de página). */
function resolveEntity(e: EntityNavegador): EntityResolved {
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
function keyOf(ent: EntityResolved, row: Row): string {
  return keyOfValues(ent.meta.pks.map((k) => (row[k] ?? null) as ValuePk));
}

/** La clave de unos valores de pk. */
function keyOfValues(values: ValuePk[]): string { return JSON.stringify(values); }

/** Los valores de la pk que pide el consumidor (uno o varios). */
function valuesOfPk(ent: EntityResolved, pk: ValuePk | ValuePk[]): ValuePk[] {
  const list = Array.isArray(pk) ? pk : [pk];
  if (list.length !== ent.meta.pks.length) throw new Error(`"${ent.plural}" tiene ${ent.meta.pks.length} pks y se pasaron ${list.length}`);
  return list;
}

/** La fila con sólo las columnas pedidas. */
function projectar(row: Row, fields: string[]): Row {
  const out: Row = {};
  for (const c of fields) out[c] = row[c] ?? null;
  return out;
}

/** El motor de datos del navegador: el CRUD por entidad con las mismas entidades y schemas que el servidor. */
export function createBrowserEngine(opts: EngineOptions): BrowserEngine { return new BrowserEngine(opts); }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `fingerprintOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const huellaOf = fingerprintOf
/** @deprecated Renombrado a `huellaOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const huellaDe = huellaOf;
;
