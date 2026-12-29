/**
 * Comprueba en un navegador el visor de `docs/`: pinta la hoja principal y una hoja abierta desde el índice,
 * sin errores de consola y sin respuestas 400 o más. Es el guion del runbook `visor-playwright`.
 *
 * Uso: node agents/scripts/runbooks/visor-playwright.mjs --kit=<checkout del kit> [--repo=<ruta>]
 *        [--principal=<encabezado>] [--boton=<entrada del índice>] [--hoja=<encabezado>]
 *
 * Sale con 0 si todo está bien, con 1 si el visor falla y con 2 si falta un argumento o el navegador.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, resolve, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** El valor de `--name=valor`, o el que se le dé por defecto. */
function option(name, fallback) {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
}

if (process.argv.some((a) => a === '--help' || a === '--ayuda')) {
  console.log('node agents/scripts/runbooks/visor-playwright.mjs --kit=<checkout del kit> [--repo=<ruta>] [--principal=<encabezado>] [--boton=<entrada>] [--hoja=<encabezado>]');
  process.exit(0);
}

const kit = option('kit', process.env.ISWC_KIT);
const docs = resolve(option('repo', '.'), 'docs');
const mainHeading = option('principal', 'Mapa del paquete');
const entry = option('boton', 'id permisos');
const pageHeading = option('hoja', 'Verbos (server)');

if (!kit) {
  console.error('visor-playwright: falta --kit=<checkout del kit> (o la variable ISWC_KIT)');
  process.exit(2);
}

/** El navegador: primero el Edge del sistema y, si no está, el Chromium de Playwright. */
async function openBrowser() {
  const { chromium } = createRequire(join(resolve(kit), 'package.json'))('playwright');
  const executablePath = process.env.CHROME_BIN;
  if (executablePath) return await chromium.launch({ headless: true, executablePath });
  return await chromium.launch({ headless: true, channel: 'msedge' }).catch(() => chromium.launch({ headless: true }));
}

// Servidor de solo lectura: nada fuera de `docs/`.
const server = createServer(async (req, res) => {
  try {
    const file = resolve(docs, `.${decodeURIComponent(new URL(req.url, 'http://x').pathname)}`);
    if (!file.startsWith(docs + sep)) throw new Error('fuera de docs');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('no');
  }
});

let browser;
try {
  browser = await openBrowser();
} catch (e) {
  console.error(`visor-playwright: no se pudo abrir el navegador: ${e.message.split('\n')[0]}`);
  process.exit(2);
}

const errors = [];
const bad = [];
let failure = '';
try {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const page = await browser.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
  await page.getByRole('heading', { name: mainHeading }).first().waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: entry, exact: true }).click();
  await page.getByRole('heading', { name: pageHeading }).first().waitFor({ timeout: 30_000 });
} catch (e) {
  failure = e.message.split('\n')[0];
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}

const ok = !failure && !errors.length && !bad.length;
console.log(`HOJAS: ${mainHeading} + ${entry}`);
console.log(`CONSOLA: ${errors.length} errores`);
console.log(`HTTP: ${bad.length} respuestas de 400 o más`);
console.log(`RESULTADO: ${ok ? 'OK' : 'FALLO'}`);
for (const line of [failure, ...errors, ...bad].filter(Boolean)) console.log(`  - ${line}`);
process.exitCode = ok ? 0 : 1;
