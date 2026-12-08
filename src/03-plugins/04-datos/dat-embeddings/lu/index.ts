/**
 * lu/ (plugin de embeddings) — la LÓGICA del plugin, repartida en módulos (el barrel de la carpeta).
 *
 * - `vectores.ts`: la matemática pura de los vectores (huella, L2, proyección, coseno, codificación).
 * - `proveedores.ts`: los adaptadores de Cloudflare (Workers AI y Vectorize) que el consumidor inyecta.
 * - `conexion.ts`: la base PROPIA de la caché (se abre, se monta y se cierra).
 * - `cache.ts`: embeber con caché por huella, búsqueda con prioridad, estadísticas y alimentación por cursor.
 * - `rules.ts`: el motor de reglas de purga (valida contra las entidades y compila a predicados).
 * - `cruce.ts`: el cruce de las reglas con la base principal (tabla temporal).
 * - `purga.ts`: la corrida de purga (pasos normales y de presión) y el informe.
 * - `usuarios.ts`: los perfiles de usuario embebidos (perfil, similares y su purga).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/cache.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/conexion.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/cruce.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/proveedores.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/purga.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/rules.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/usuarios.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-embeddings/lu/vectores.ts";
