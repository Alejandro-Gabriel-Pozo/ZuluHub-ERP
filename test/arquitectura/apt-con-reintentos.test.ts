import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Todo workflow que instala Chromium de Playwright (que usa apt para sus dependencias del sistema) configura antes los reintentos y el tope de espera de apt. Previene: el job que muere en la instalación por un
 * `Connection timed out` aislado de la red del runner, antes de correr una sola prueba (visto el 01/12/2026 en «Recorrido (2)» de `main` y «Recorrido (3)» de #705: tres veces en un día). Cada caso es una violación inyectada.
 */
const RAIZ = join(import.meta.dirname, "../..");
const WORKFLOWS = ["ci.yml", "gate-rapido.yml"];
const leer = (nombre: string) => readFileSync(join(RAIZ, ".github/workflows", nombre), "utf8");

/** Lo que está mal en un workflow (vacío = cumple): cada instalación de Playwright tiene, antes, la configuración de apt de su job. */
function problemas(texto: string): string[] {
  const salida: string[] = [];
  const lineas = texto.split("\n").filter((l) => !l.trimStart().startsWith("#"));
  let configurado = false;
  lineas.forEach((linea, i) => {
    if (/^ {2}[a-z-]+:\s*$/.test(linea)) configurado = false;
    if (
      linea.includes("/etc/apt/apt.conf.d/") &&
      linea.includes("Acquire::Retries") &&
      linea.includes("Acquire::http::Timeout")
    ) {
      configurado = true;
    }
    if (/npx playwright install(?:-deps)? /.test(linea) && !configurado) {
      salida.push(`línea ${i + 1}: instala Playwright sin configurar antes los reintentos de apt`);
    }
  });
  return salida;
}

describe("apt con reintentos antes de instalar Playwright", () => {
  it.each(WORKFLOWS)("%s cumple", (nombre) => {
    expect(problemas(leer(nombre))).toEqual([]);
  });

  it.each(WORKFLOWS)("%s instala Playwright al menos una vez (la regla no es vacía)", (nombre) => {
    expect(leer(nombre)).toMatch(/npx playwright install/);
  });

  describe("violaciones inyectadas", () => {
    const caso = (nombre: string, mutar: (t: string) => string) =>
      it(nombre, () => {
        expect(problemas(mutar(leer("ci.yml"))).length).toBeGreaterThan(0);
      });
    caso("se quitan los reintentos", (t) => t.replaceAll('Acquire::Retries "5";', ""));
    caso("se quita el tope de espera", (t) => t.replaceAll('Acquire::http::Timeout "30";', ""));
    caso("el paso de apt queda después de la instalación", (t) =>
      t
        .replace("/etc/apt/apt.conf.d/80-reintentos", "/etc/apt/apt.conf.d/80-reintentos")
        .replaceAll("sudo tee /etc/apt/apt.conf.d/80-reintentos", "cat >/dev/null #"),
    );
  });
});
