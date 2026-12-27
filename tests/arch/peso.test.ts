/**
 * El peso del repo: el CDN (jsDelivr) rechaza a ratos (403) un paquete de más de 50 MB, y de él cargan DER todas las apps.
 */
import { assert, assertEquals } from "@std/assert";

/** Lo más que puede pesar lo versionado (MB): deja aire hasta el límite de 50 del CDN. */
const MAX_MB = 40;

Deno.test("arch: lo versionado cabe en el límite del CDN", async () => {
  const out = await new Deno.Command("git", { args: ["ls-files", "-z"], cwd: new URL("../../", import.meta.url), stdout: "piped" }).output();
  assertEquals(out.code, 0, "git lista lo versionado");
  const files = new TextDecoder().decode(out.stdout).split("\0").filter(Boolean);
  let bytes = 0;
  for (const file of files) bytes += (await Deno.stat(new URL(`../../${file}`, import.meta.url)).catch(() => null))?.size ?? 0;
  const mb = bytes / 1048576;
  assert(files.length > 100, `git listó ${files.length} ficheros`);
  assert(mb < MAX_MB, `lo versionado pesa ${mb.toFixed(1)} MB (máximo ${MAX_MB}): encoge las imágenes con \`deno task docs:png\``);
});
