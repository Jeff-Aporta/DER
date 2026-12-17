## Qué resuelve

Los roles de cada usuario, en dos niveles: los que tiene en todo el sistema (por ejemplo `root`) y los que tiene dentro de una app concreta (por ejemplo, administrador de la app 7).

## Cuándo usarlo

- Un usuario tiene roles en todo el sistema (por ejemplo `root`) y también roles dentro de una app concreta.

## Configuración

## Permisos y seguridad

## Rutas

## Ejemplos

## Detalle y reglas

### Cómo se usa

- Los nombres de los roles los decide cada app (puede declarar su catálogo en la configuración); DER solo da el modelo y las herramientas.
- Al iniciar sesión, `conRoles` carga los roles en la sesión; `tieneRolGlobal` y `tieneRolEnApp` responden si alguien los tiene.
- `misRoles()` devuelve los roles de quien pregunta: `{ globales: ["root"], apps: { "7": ["admn_main"] } }`.

No depende de [[id-identity|identidad]] ni de [[id-permissions|permisos]]: los roles dicen **quién es** alguien; los permisos dicen **qué puede hacer** cada rol.
