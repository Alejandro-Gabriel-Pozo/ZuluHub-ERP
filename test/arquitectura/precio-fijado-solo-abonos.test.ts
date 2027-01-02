import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * «Vender con precio fijado» saltea el precio del catálogo y el permiso de escribir uno: solo lo puede usar `abonos` para cobrar una cuota congelada. Previene: que otro módulo, la composición o una
 * app lo usen para vender a un precio que alguien eligió. Los nombres se buscan en todo `src/` y `apps/`; fuera de `ventas`, solo `abonos/casos-de-uso/cobro.ts`.
 */
const RAIZ = join(import.meta.dirname, "../..");
const NOMBRES = /\b(venderConPrecioFijadoEnTx|precioFijado)\b/;
const PERMITIDOS = [/^src\/modulos\/ventas\//, /^src\/modulos\/abonos\/casos-de-uso\/cobro\.ts$/];

const archivos = (carpeta: string): string[] =>
  readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "node_modules" || e.name.startsWith(".")) return [];
    const ruta = join(carpeta, e.name);
    return e.isDirectory() ? archivos(ruta) : /\.tsx?$/.test(e.name) ? [ruta] : [];
  });

const fueraDeLugar = (rutas: readonly Readonly<{ ruta: string; texto: string }>[]): string[] =>
  rutas
    .filter((a) => NOMBRES.test(a.texto) && !PERMITIDOS.some((p) => p.test(a.ruta)))
    .map((a) => a.ruta);

describe("el precio fijado por el servidor es solo de abonos", () => {
  it("en el repositorio real", () => {
    const reales = ["src", "apps"].flatMap((c) =>
      archivos(join(RAIZ, c)).map((ruta) => ({
        ruta: relative(RAIZ, ruta).replaceAll("\\", "/"),
        texto: readFileSync(ruta, "utf8"),
      })),
    );
    expect(fueraDeLugar(reales)).toEqual([]);
  });

  it("violación inyectada: otro módulo o una app que lo use se detecta", () => {
    expect(
      fueraDeLugar([
        { ruta: "src/modulos/salon/x.ts", texto: "venderConPrecioFijadoEnTx(tx)" },
        { ruta: "apps/web/x.ts", texto: "{ precioFijado: p }" },
        { ruta: "src/modulos/abonos/casos-de-uso/cobro.ts", texto: "venderConPrecioFijadoEnTx" },
      ]),
    ).toEqual(["src/modulos/salon/x.ts", "apps/web/x.ts"]);
  }, 60_000);
});
