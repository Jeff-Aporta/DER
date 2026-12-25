---
name: visor-playwright
description: Verificar con Playwright el visor de docs/ (el custom element docs-book del kit iswc-docs-kit): servir las hojas por HTTP en un puerto libre, abrir el visor, esperar a que pinten la hoja principal y una hoja de plugin, y exigir cero errores de consola y cero respuestas 400 o más.
disparadores:
  - "verificar el visor con Playwright"
  - "el visor no pinta la hoja"
  - "comprobar docs/index.html en el navegador"
  - "errores de consola en el visor"
  - "auditar el visor de documentación"
---

# Runbook: verificar el visor de `docs/` con Playwright

> Procedimiento **repetible**: vale para DER y para cualquier otro repo del estudio con el mismo visor
> (el custom element `docs-book` del plugin `iswc-docs-kit`).
> Vive en el repo de la app (`<repo>/agents/runbooks/`); el perfil que lo usa lo enlaza desde
> `<BAUL>/transversales/dsh-perfiles/perfiles/<perfil>/runbooks/`.

## Qué verifica

1. La hoja principal (`README.md`) **se pinta**: el visor carga su `.md` y lo renderiza.
2. Una hoja de plugin **se pinta** al abrirla desde el índice (el índice es una lista de botones).
3. **Cero errores de consola** y **cero respuestas `>= 400`** en todo el recorrido (el visor no puede
   pedir una hoja, un adjunto o un script que no exista).

## Rutas por equipo

> `<BAUL>` es la carpeta del baul de trabajo: en el PC, la carpeta `VPS` del disco `D:`; en el VPS, `/root/work`.

| Cosa | PC | VPS |
|---|---|---|
| Repo de la app | `<BAUL>/transversales/<repo>` | `/root/work/transversales/<repo>` |
| Hojas y visor | `<repo>/docs/` | `<repo>/docs/` |
| Playwright (el del kit) | `<BAUL>/transversales/iswc-full/base/is-webcomponents/node_modules/playwright` | `/root/work/transversales/iswc-full/base/is-webcomponents/node_modules/playwright` |
| Chromium de Playwright | el `chromium_headless_shell` de la caché de Playwright del usuario | el de la caché de Playwright del nodo (`CHROME_BIN` si no casa) |

## Reglas que no se rompen

1. **El visor se sirve por HTTP, nunca con `file://`**: el visor pide las hojas con `fetch`, y `file://` no lo permite.
2. **Un puerto libre del tirón**: nunca `8080`, `4200`, `4420` ni `5500` (los usan los servicios del estudio).
   El puerto se elige en el servidor de la prueba, no se fija en el repo.
3. **El navegador es headless y determinista**: se espera a `load` y se comprueba con **roles y textos exactos**
   (`getByRole('heading', { name: '…' })`), no con esperas de milisegundos.
4. **El texto de la hoja se busca como ENCABEZADO**: el mismo texto aparece también en el índice de la hoja
   (un enlace oculto). Con `getByText` se agarra el oculto y la comprobación falla sin motivo.
5. **Nada de secretos ni de datos reales**: el servidor de la prueba sirve solo `docs/`.

## To-do fijo (los pasos)

### 1. Servir `docs/` por HTTP en un puerto libre

```js
// servidor estatico: solo las hojas y los adjuntos de docs/
const TIPOS = { '.html': 'text/html; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const servidor = createServer(async (req, res) => {
  const ruta = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  try {
    const cuerpo = await readFile(join(RAIZ, 'docs', ruta));
    res.writeHead(200, { 'content-type': TIPOS[extname(ruta)] ?? 'application/octet-stream' });
    res.end(cuerpo);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('no');
  }
});
await new Promise((r) => servidor.listen(PUERTO, '127.0.0.1', r));
```

> `RAIZ` es la raíz del repo (se calcula con `join(dirname(fileURLToPath(import.meta.url)), '..')` **fuera** del repo
> versionado; en la prueba se apunta a la carpeta de trabajo).

### 2. Abrir el visor y recoger los fallos

```js
const pagina = await navegador.newPage();
const errores = [];
const malos = [];
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
pagina.on('pageerror', (e) => errores.push('pageerror: ' + e.message));
pagina.on('response', (r) => { if (r.status() >= 400) malos.push(r.status() + ' ' + r.url()); });
await pagina.goto(URL, { waitUntil: 'load' });
```

### 3. La hoja principal se pinta

```js
await pagina.getByRole('heading', { name: 'Mapa del paquete' }).first().waitFor({ timeout: 30000 });
```

### 4. Una hoja de plugin se pinta (desde el índice)

```js
await pagina.getByRole('button', { name: 'id permisos', exact: true }).click();
await pagina.getByRole('heading', { name: 'Verbos (server)' }).first().waitFor({ timeout: 30000 });
```

> Las entradas del índice son **botones** (`<button>`) con el título de la hoja: no son enlaces.

### 5. Exigir la limpieza

```js
// 0 errores de consola y 0 respuestas >= 400 en todo el recorrido
if (errores.length || malos.length) throw new Error(errores.join(' | ') + ' || ' + malos.join(' | '));
```

### 6. Limpiar

Cerrar el navegador y el servidor; borrar el script temporal (va en `.dsh-tmp/`, que está en el `.gitignore`).

## Qué hacer si falla

| Síntoma | Causa | Arreglo |
|---|---|---|
| La hoja no se ve y la consola dice que falta un custom element | el visor se abrió con `file://` o el CDN no respondió | servir por HTTP; comprobar que la red del nodo llega al CDN del kit |
| `getByText` no encuentra el texto | se agarró el enlace oculto del índice | usar `getByRole('heading', …)` |
| Un `404` en la consola | el visor pide una hoja que no está en la lista | la lista del visor la escribe el generador (`deno task docs:plugins`): se regenera |
| El visor pide un `.json` de adjuntos y da `404` | falta el fichero generado en `docs/**/adjuntos/` | se regenera con el script de diagramas del repo |

## Informe

```
RUNBOOK: visor-playwright
NODO: <pc|vps>
PASOS: <n ok>/6
RESULTADO: <OK|FALLO>
HOJAS: <principal> + <plugin>
CONSOLA: <n errores>
HTTP: <n respuestas >= 400>
```
