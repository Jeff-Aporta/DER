## Qué resuelve

El registro de los **plugins transversales que una app adopta**: cada plugin entra por su **manifiesto** (qué es, de dónde sale, qué hash tiene su contenido y a qué apps se concede) y el servidor **verifica la integridad** de lo que llega antes de admitirlo. Un plugin público se carga con su SHA (40 hex: el commit exacto) y con su hash (sha-256 del contenido); si el contenido no coincide con el hash que dice el manifiesto, la carga se rechaza (400) y el plugin no queda registrado. Un plugin privado exige el **token de una app** (un JWT HS256 con `tipo: "app"`): un usuario humano nunca carga un plugin privado. Los permisos entre apps están **cerrados por defecto** (lo que no está concedido en la configuración, no se carga) y cada carga queda **auditada** (quién pidió qué).

## Cuándo usarlo

- Cuando una app (o una API) va a **consumir plugins de otros repositorios** y quiere saber de dónde salió cada uno, con qué hash y quién lo autorizó.
- Cuando un plugin **privado** (el de una app concreta) lo consume otra: hace falta el token de la app y la lista de permisos que la concede.
- Cuando se quiere **una sola puerta de entrada** para los plugins que se instalan en una app (en vez de un `import` distinto por plugin).
- **NO** cuando lo que se quiere es sólo un plugin propio de la app: eso no se registra, se importa (y el plugin propio se queda en su repo).

## Configuración

| Clave | Qué es | Por defecto |
|---|---|---|
| `secreto` | El secreto (HS256, mínimo 32 caracteres) con el que se firman y verifican los tokens de las apps. Admite `"env:NOMBRE"`. | — (sin secreto, los plugins privados no se pueden cargar) |
| `apps` | Qué app puede cargar qué plugin: `{ "mi-app": ["wompi"] }`. **Cerrado por defecto**: lo que no está aquí, no se puede cargar. | `{}` (nadie puede cargar nada) |

Los servicios opcionales (los que le pasa el consumidor al montar el plugin):

| Servicio | Qué es |
|---|---|
| `auditoria` | `{ registrar(evento) }`: donde se anota cada carga (la acción, la app que la pidió y el plugin). Si no está, la carga sigue funcionando (sin auditar). |
| `descargar` | `(url) => Promise<string>`: cómo se baja el contenido de un plugin cuando el manifiesto no lo trae en la petición. Sin él, se usa `fetch`. |

## Permisos y seguridad

- Las tres rutas (`POST plugins/cargar`, `GET plugins/consultar`, `GET plugins/listar`) son **públicas** en el sentido de que no exigen sesión de usuario: quien las llama es una **app** (con su token) o un operador.
- Un plugin **protegido** (todo privado, y también un público que se declare protegido) exige el token de una app: sin token, **401**; con un token que no es de una app (el de un usuario), **401**; con una app sin permiso, **403**.
- La identidad de la app sale del token (`claims.tipo === "app"`, `claims.app`): el **usuario nunca** obtiene un token de app. El token lo emite el consumidor (con su propia puerta), con el verbo `emitirTokenApp`.
- Los permisos son de **app a plugin**: la configuración del servidor (`cfg.apps`) dice qué app puede cargar qué plugin, y el manifiesto dice a qué apps se concede ese plugin (si su lista está vacía, no se restringe).

## Rutas

La tabla (`dat_plugins`) **no** se publica por CRUD: se toca por las rutas del plugin (`cargar` la carga y el registro, `consultar` y `listar` lo que ya está adoptado).

## Ejemplos

```ts
// el servidor
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { pluginsServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-plugins/index.ts";

const plugins = createServer(pluginsServer, {
  db,
  cfg: { secreto: "env:PLUGINS_SECRET", apps: { "mi-app": ["wompi"] } },
});
const router = createRouter(ctrls, { basePath: "/api", plugins: [plugins] });
await router.seed();
```

```ts
// el cliente: la app pide un plugin privado con su token
const plugins = createClient(pluginsPlugin, { baseUrl: "/api", headers: { authorization: `Bearer ${tokenDeApp}` } });
await plugins.cargar({
  nombre: "wompi",
  origen: "privado",
  api: "https://muestralo-wompi-api.com/api/plugins/wompi",
  hash: "…",
  contenido: "…",
});
```

```ts
// el consumidor emite el token de su app (con su propia puerta, no por HTTP)
const token = await plugins.emitirTokenApp("mi-app", ["wompi"], 3600);
```

## Detalle y reglas

- **El manifiesto** es lo único que se acepta: `{ nombre, origen, url | api, sha, hash, ruta, apps, expuesto, protegido }`. Lo público necesita `url` y `sha` (40 hex); lo privado necesita `url` o `api` y siempre queda protegido.
- **La ruta** del plugin (dentro de su carpeta) se valida con la regla del núcleo (`rutaSegura`, la misma del CDN): no puede ser absoluta ni llevar `..`.
- **El hash** es sha-256 del contenido, en hexadecimal (64 caracteres). Se compara con el del manifiesto ANTES de registrar nada.
- **La tabla** es `dat_plugins` (prefijo del dominio) y su llave es el nombre del plugin: cargar dos veces el mismo plugin lo **actualiza**, no lo duplica.
- **El registro** es lo que la app consulta después (`consultar` y `listar`): de dónde sale el plugin, su hash, su SHA y las apps a las que se concede.
- **El MCP** del plugin publica tres procedimientos: `cargar`, `consultar` y `listar`.
