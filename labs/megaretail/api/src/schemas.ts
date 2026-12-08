/**
 * schemas.ts (api) — tipos del servidor del lab (uno por línea): POJOs de cada entidad, el mapa de controllers y la app armada.
 */
import type { PojoOf, ServerController, ServerPlugin, Router, Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { CategoriaSchema, ClienteSchema, DetalleVentaSchema, InventarioSedeSchema, MovimientoInventarioSchema, ProductoProveedorSchema, ProductoSchema, ProveedorSchema, SedeSchema, VendedorSchema, VentaSchema } from "./domain/index.ts";

type Sede = PojoOf<typeof SedeSchema>;
type Proveedor = PojoOf<typeof ProveedorSchema>;
export type Categoria = PojoOf<typeof CategoriaSchema>;
export type Producto = PojoOf<typeof ProductoSchema> & { categoria?: Categoria | null; proveedores?: ProductoProveedor[] };
export type ProductoProveedor = PojoOf<typeof ProductoProveedorSchema> & { proveedor?: Proveedor | null; producto?: Producto | null };
export type InventarioSede = PojoOf<typeof InventarioSedeSchema> & { sede?: Sede | null; producto?: Producto | null };
type Vendedor = PojoOf<typeof VendedorSchema> & { sede?: Sede | null };
type Cliente = PojoOf<typeof ClienteSchema>;
export type Venta = PojoOf<typeof VentaSchema> & { sede?: Sede | null; vendedor?: Vendedor | null; cliente?: Cliente | null; detalles?: DetalleVenta[] };
type DetalleVenta = PojoOf<typeof DetalleVentaSchema> & { producto?: Producto | null; venta?: Venta | null };
type MovimientoInventario = PojoOf<typeof MovimientoInventarioSchema>;
/** Un ServerController por entidad del dominio. */
export type Controllers = { sedes: ServerController<Sede>; proveedores: ServerController<Proveedor>; categorias: ServerController<Categoria>; productos: ServerController<Producto>; productosProveedores: ServerController<ProductoProveedor>; inventarios: ServerController<InventarioSede>; vendedores: ServerController<Vendedor>; clientes: ServerController<Cliente>; ventas: ServerController<Venta>; detalles: ServerController<DetalleVenta>; movimientos: ServerController<MovimientoInventario> };
/** Plugins de seguridad armados: identidad (usuarios) y permisos (roles). */
export type SecurityPlugins = { auth: ServerPlugin; permisos: ServerPlugin };
/** Un rol del plugin de permisos (el resumen público que devuelve DER). */
export type RolPermisos = { irol: string; iempresa: string | null; grupo: string | null; clave: string; nombre: string; descripcion: string | null; etiqueta: string | null; nivel: number; sistema: boolean };
/** Una asignación de rol a un usuario (el plugin de permisos no publica su CRUD). */
type AsignacionRol = { iusuario: string; iempresa: string; irol: string };
/** Los verbos del plugin de permisos que usa el lab (el plugin los deja como métodos dinámicos). */
export type VerbosPermisos = { roles(empresa?: string | null): Promise<RolPermisos[]>; rolesUsuario(iusuario: string, empresa: string): Promise<AsignacionRol[]>; crearRol(actor: string, empresa: string, input: { clave: string; nombre: string; etiqueta?: string; nivel?: number; permisos?: string[] }): Promise<RolPermisos>; ponerRoles(iusuario: string, empresa: string, claves: string[]): Promise<void> };
/** Opciones de `buildApp`: `front` = carpeta del front a servir en `GET /app` (default `../front/`). */
export type AppOptions = { front?: URL};
/** La app armada: base, controllers, plugins, router y el seed completo (tablas + DER de permisos + usuarios de muestra). */
export type App = { db: Database; controllers: Controllers; plugins: SecurityPlugins; router: Router; seed(): Promise<void>; seedDatos(): Promise<void> };
/** Usuario del lab para el selector del front: id, nombre, activo y roles asignados. */
export type UsuarioLab = { iusuario: string; nombre: string | null; bactivo: boolean; roles: string[] };
/** Usuario de muestra que siembra el lab. */
export type UsuarioSemilla = { iusuario: string; nombre: string; email: string; roles: string[] };
