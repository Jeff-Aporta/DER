/**
 * POJOs: toda columna es un getter/setter con su casteo. Los datos viven en `this.f`.
 *
 * Dos formas de declararlos (combinables):
 *
 * 1. Generada desde el schema JSON (recomendada):
 *    ```ts
 *    class Producto extends pojoOf(ProductoSchema) {
 *      declare categoria: Categoria | null;   // relaciones: sólo el tipo, el accessor se genera
 *      get etiqueta() { return `${this.nombre} ($${this.precio})`; }
 *    }
 *    ```
 * 2. Manual, al estilo clásico (el schema sigue siendo la fuente para Zod/seed/SQL):
 *    ```ts
 *    class Producto extends Pojo {
 *      static override schema = ProductoSchema;
 *      get nombre(): string | null { return this.f["nombre"] as string; }
 *      set nombre(v: unknown) { this.f["nombre"] = toStr(v); }
 *    }
 *    ```
 * Sin clase: `defineEntity({ schema, ... })` genera el POJO y `controller.pojo(content?)` lo instancia.
 *
 * Acciones JSON parciales y tipadas (con el molde Zod del schema; el resultado se valida y nunca sale del molde):
 *   p.insert(cambios)       upsert profundo: lo no mencionado se conserva; `null` → null si la columna lo admite
 *   p.insertIgnore(cambios) sólo agrega lo que no está definido (nunca pisa)
 *   p.update(cambios)      sólo cambia lo que ya está definido
 *   p.delete(query)        quita (deja sin definir) lo marcado; en json con molde quita dentro del json
 *   p.get(query)           JSON con sólo lo marcado (estructura desde la raíz)
 *   p.replace(obj)         reemplazo directo de todo el contenido
 * Una columna `json` SIN `zod` no tiene molde: cualquier acción la reemplaza completa (replace directo).
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */
import { CASTS, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { schemaMeta } from "@Jeff-Aporta/DER/src/01-objects/meta.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { GeneratedPojoClass, Patch, PojoClass, PojoInit, PojoPartialOp, PojoQuery, Schema, SchemaMeta, TConsulta } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { pojoValues, schemaZod, zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";

const RESERVED = new Set(["f", "assign", "toJSON", "pkValues", "pkOnly", "constructor", "insert", "insertIgnore", "update", "delete", "get", "replace"]);

/** Base de todo POJO: campos en `f`, casteo por setters, serialización y acciones JSON parciales validadas con el molde. */
export abstract class Pojo {
  /** Schema JSON de la clase (lo fija `pojoOf` o la subclase manual). */
  static schema: Schema;
  /** Almacenamiento de los campos. */
  protected declare f: Record<string, unknown>;

  constructor(init?: PojoInit | Pojo) {
    Object.defineProperty(this, "f", { value: {}, writable: true, enumerable: false });
    if (init) this.assign(init);
  }

  /** Metadata resuelta del schema de la clase. */
  static get meta(): SchemaMeta {
    return schemaMeta(this.schema);
  }

  get $meta(): SchemaMeta {
    return (this.constructor as typeof Pojo).meta;
  }

  /** Crea una instancia casteando un objeto plano (o devuelve la misma si ya es de la clase). */
  static fromJSON<T extends Pojo>(this: new (init?: PojoInit) => T, obj: unknown): T {
    if (obj instanceof this) return obj;
    return new this((obj ?? {}) as PojoInit);
  }

  /** Lista de instancias a partir de un arreglo de objetos planos (no arreglo → lista vacía). */
  static fromList<T extends Pojo>(this: new (init?: PojoInit) => T, list: unknown): T[] {
    if (!Array.isArray(list)) return [];
    return list.map((o) => (o instanceof this ? o : new this((o ?? {}) as PojoInit)));
  }

  /** Lee el campo `k` por reflexión: pasa por el getter de la clase (el accessor generado o el de la subclase). */
  campo(k: string): unknown {
    return Reflect.get(this, k);
  }

  /** Escribe el campo `k` por reflexión: pasa por el setter de la clase (el accessor generado o el de la subclase). */
  ponCampo(k: string, v: unknown): void {
    Reflect.set(this, k, v);
  }

  /** Asigna sólo las llaves conocidas del schema (columnas y relaciones), pasando por los setters. */
  assign(obj: PojoInit | Pojo): this {
    const { columns, relations } = this.$meta;
    for (const k of [...Object.keys(columns), ...Object.keys(relations)]) {
      const v = obj instanceof Pojo ? obj.campo(k) : obj[k];
      if (v !== undefined) this.ponCampo(k, v);
    }
    return this;
  }

  /** Valores de las pks en orden. */
  pkValues(): unknown[] {
    return this.$meta.pks.map((k) => this.campo(k));
  }

  /** Copia con sólo las pks. */
  pkOnly(): this {
    const C = this.constructor as new (init?: PojoInit) => this;
    const o: PojoInit = {};
    for (const k of this.$meta.pks) o[k] = this.campo(k);
    return new C(o);
  }

  /** Serializa columnas (incluidas virtuales) y relaciones definidas; omite lo `undefined`. */
  toJSON(): Record<string, unknown> {
    const { columns, relations } = this.$meta;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(columns)) {
      const v = this.campo(k);
      if (v === undefined) continue;
      out[k] = v instanceof Date ? v.toISOString() : v;
    }
    for (const k of Object.keys(relations)) {
      const v = this.campo(k);
      if (v === undefined) continue;
      if (Array.isArray(v)) out[k] = v.map((x) => (x instanceof Pojo ? x.toJSON() : x));
      else out[k] = v instanceof Pojo ? v.toJSON() : v;
    }
    return out;
  }

  // ------------------------------------------------------------------ acciones JSON (Obj + Zod)

  /** Vía DINÁMICA de las tres acciones parciales: un record de cambios por nombre de campo (la usan los controllers). */
  aplicar(op: PojoPartialOp, cambios: Record<string, unknown>): this {
    return this.#partial(op, cambios);
  }

  /** Upsert profundo: lo no mencionado se conserva; `null` → null si la columna lo admite, si no se quita. Valida con el molde. */
  insert(cambios: Patch<this>): this {
    return this.#partial("insert", cambios);
  }

  /** Agrega solo lo que no está definido (nunca pisa). */
  insertIgnore(cambios: Patch<this>): this {
    return this.#partial("insertIgnore", cambios);
  }

  /** Cambia solo lo que ya está definido (no crea llaves). */
  update(cambios: Patch<this>): this {
    return this.#partial("update", cambios);
  }

  /** Quita (deja sin definir) lo que marque la consulta; en json con molde quita dentro del json. */
  delete(query: PojoQuery<this>): this {
    return this.#commit(Obj.delete(this.toJSON(), query as TConsulta) as Record<string, unknown>);
  }

  /** JSON con solo lo marcado por la consulta (estructura desde la raíz). */
  get(query: PojoQuery<this>): Record<string, unknown> {
    return Obj.get(this.toJSON(), query as TConsulta) as Record<string, unknown>;
  }

  /** Reemplazo directo de todo el contenido (validado con el molde). */
  replace(obj: PojoInit | Pojo): this {
    return this.#commit(obj instanceof Pojo ? obj.toJSON() : obj);
  }

  #partial(op: PojoPartialOp, cambios: Record<string, unknown>): this {
    const base = this.toJSON();
    const z = schemaZod(this.$meta.schema);
    let next: Record<string, unknown>;
    if (op === "insert") next = Obj.insert(base, cambios, z.molde) as Record<string, unknown>;
    else if (op === "insertIgnore") next = Obj.insertIgnore(base, cambios) as Record<string, unknown>;
    else next = Obj.update(base, cambios) as Record<string, unknown>;
    // json sin molde → reemplazo directo
    for (const [k, c] of Object.entries(this.$meta.columns)) {
      if (c.type !== "json" || c.zod || cambios[k] === undefined) continue;
      const existe = base[k] !== undefined;
      if (op === "insert" || (op === "insertIgnore" && !existe) || (op === "update" && existe)) next[k] = cambios[k];
    }
    return this.#commit(next);
  }

  /** Castea `next` en una instancia nueva, valida con el Zod `row` y recién entonces reemplaza el contenido. */
  #commit(next: Record<string, unknown>): this {
    const C = this.constructor as new (init?: PojoInit) => this;
    const tmp = new C(next);
    const r = schemaZod(this.$meta.schema).row.safeParse(pojoValues(tmp));
    if (!r.success) throw new ValidationError(zodMessage(r.error));
    this.f = { ...tmp.f };
    return this;
  }
}

/**
 * Genera una clase base con un getter/setter casteado por cada columna y relación del schema.
 * Si una subclase redefine el accessor, el suyo tiene prioridad.
 */
export function pojoOf<const S extends Schema>(schema: S): GeneratedPojoClass<S> {
  const meta = schemaMeta(schema);
  for (const k of [...Object.keys(meta.columns), ...Object.keys(meta.relations)]) {
    if (RESERVED.has(k)) throw new Error(`"${k}" es un nombre reservado del POJO`);
  }
  class Generated extends Pojo {
    static override schema: Schema = schema;
  }
  for (const [k, def] of Object.entries(meta.columns)) {
    const cast = CASTS[def.type];
    if (!cast) throw new Error(`Tipo de columna desconocido "${def.type}" en "${k}"`);
    const set = function (this: { f: Record<string, unknown> }, v: unknown) {
      this.f[k] = v === undefined ? undefined : cast(v);
    };
    Object.defineProperty(Generated.prototype, k, { get(this: { f: Record<string, unknown> }) { return this.f[k]; }, set, enumerable: true, configurable: true });
  }
  for (const [k, rel] of Object.entries(meta.relations)) {
    const set = function (this: { f: Record<string, unknown> }, v: unknown) {
      this.f[k] = castRelation(rel.kind, resolvePojo(rel.target), v);
    };
    Object.defineProperty(Generated.prototype, k, { get(this: { f: Record<string, unknown> }) { return this.f[k]; }, set, enumerable: true, configurable: true });
  }
  // Frontera de generación: la clase se construye en runtime con un accessor por columna; el tipo se declara en schemas.ts.
  return Generated as GeneratedPojoClass<S>;
}

/** Clase del POJO de `RelationDef.target`: thunk, o nombre de entidad resuelto en el registro global. */
export function resolvePojo(target: string | (() => PojoClass<any>)): PojoClass<any> {
  if (typeof target === "function") return target();
  return registry.pojoClass(target);
}

/** Casteo de relaciones, útil también para POJOs manuales. */
export function castRelation(kind: "one" | "many", target: PojoClass<any>, v: unknown): unknown {
  if (v === undefined) return undefined;
  if (typeof v === "string") v = JSON.parse(v);
  if (kind === "many") return v == null ? [] : target.fromList(v);
  return v == null ? null : target.fromJSON(v);
}
