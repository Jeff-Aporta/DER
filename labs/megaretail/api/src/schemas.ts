/**
 * schemas.ts (api) — tipos del servidor del lab (uno por línea): POJOs de cada entidad, el mapa de controllers y la app armada.
 */
import type { PojoOf, ServerController, ServerPlugin, Router, Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { CategorySchema, ClientSchema, DetailVentaSchema, InventarioSedeSchema, MovimientoInventarioSchema, ProductoProviderSchema, ProductoSchema, ProviderSchema, SedeSchema, VendedorSchema, VentaSchema } from "./domain/index.ts";

type Sede = PojoOf<typeof SedeSchema>;
type Provider = PojoOf<typeof ProviderSchema>;
export type Category = PojoOf<typeof CategorySchema>;
export type Producto = PojoOf<typeof ProductoSchema> & { categoria?: Category | null; proveedores?: ProductoProvider[] };
export type ProductoProvider = PojoOf<typeof ProductoProviderSchema> & { proveedor?: Provider | null; producto?: Producto | null };
export type InventarioSede = PojoOf<typeof InventarioSedeSchema> & { sede?: Sede | null; producto?: Producto | null };
type Vendedor = PojoOf<typeof VendedorSchema> & { sede?: Sede | null };
type Client = PojoOf<typeof ClientSchema>;
export type Venta = PojoOf<typeof VentaSchema> & { sede?: Sede | null; vendedor?: Vendedor | null; cliente?: Client | null; detalles?: DetailVenta[] };
type DetailVenta = PojoOf<typeof DetailVentaSchema> & { producto?: Producto | null; venta?: Venta | null };
type MovimientoInventario = PojoOf<typeof MovimientoInventarioSchema>;
/** Un ServerController por entidad del dominio. */
export type Controllers = { sedes: ServerController<Sede>; proveedores: ServerController<Provider>; categorias: ServerController<Category>; productos: ServerController<Producto>; productosProveedores: ServerController<ProductoProvider>; inventarios: ServerController<InventarioSede>; vendedores: ServerController<Vendedor>; clientes: ServerController<Client>; ventas: ServerController<Venta>; detalles: ServerController<DetailVenta>; movimientos: ServerController<MovimientoInventario> };
/** Plugins de seguridad armados: identidad (usuarios) y permisos (roles). */
export type SecurityPlugins = { auth: ServerPlugin; permisos: ServerPlugin };
/** Una asignación de rol a un usuario (el plugin de permisos no publica su CRUD). */
type AssignmentRole = { iusuario: string; iempresa: string; irol: string };
/** Los verbos del plugin de permisos que usa el lab (el plugin los deja como métodos dinámicos). */
export type VerbsPermissions = { rolesUsuario(iusuario: string, empresa: string): Promise<AssignmentRole[]>; ponerRoles(iusuario: string, empresa: string, keys: string[]): Promise<void> };
/** Opciones de `buildApp`: `front` = carpeta del front a servir en `GET /app` (default `../front/`). */
export type AppOptions = { front?: URL};
/** La app armada: base, controllers, plugins, router y el seed completo (tablas + DER de permisos + usuarios de muestra). */
export type App = { db: Database; controllers: Controllers; plugins: SecurityPlugins; router: Router; seed(): Promise<void>; seedDatos(): Promise<void> };
/** Usuario del lab para el selector del front: id, nombre, activo y roles asignados. */
export type UsuarioLab = { iusuario: string; nombre: string | null; bactivo: boolean; roles: string[] };
/** Usuario de muestra que siembra el lab. */
export type UsuarioSemilla = { iusuario: string; nombre: string; email: string; roles: string[] };
