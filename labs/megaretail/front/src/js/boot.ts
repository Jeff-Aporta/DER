/**
 * boot.ts — tema y paleta ANTES del primer pintado. Script plano (IIFE), síncrono en <head>.
 * Orden: localStorage del kit (`iswc-theme`, `iswc-palette`) > `light` / `contapyme`. El lab es de tema claro.
 */
(function () {
  const root = document.documentElement;
  const read = (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  const tema = read("iswc-theme") === "dark" ? "dark" : "light";
  root.dataset["theme"] = tema;
  root.classList.toggle("theme-dark", tema === "dark");
  root.classList.toggle("theme-light", tema === "light");
  root.dataset["palette"] = read("iswc-palette") || "contapyme";
})();
