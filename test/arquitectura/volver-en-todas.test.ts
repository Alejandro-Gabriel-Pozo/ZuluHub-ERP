import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { HREFS_DE_PANTALLAS_DEL_MENU } from "../../apps/web/ui/navegacion/menu";
import { SIN_VOLVER, VUELVE_A, YA_VUELVEN } from "../../apps/web/ui/navegacion/volver";

/**
 * TODA PANTALLA TIENE SALIDA (DEC-PAN-132; dueño: «SI VOLVER EN TODAS»). Cada `page.tsx` de `(operacion)` está clasificada: vuelve a otra, ya trae su volver, no lo lleva con un motivo, o está en el
 * menú. Previene: una pantalla nueva que nace sin forma de volver, y un destino que no existe. No ve: que la pantalla de `YA_VUELVEN` siga teniendo su botón (lo ven sus pruebas y recorridos).
 */
const RAIZ = join(__dirname, "../../apps/web/app/s/app/(operacion)");

const paginas = readdirSync(RAIZ, { recursive: true, encoding: "utf8" })
  .filter((archivo) => archivo === "page.tsx" || archivo.endsWith(`${sep}page.tsx`))
  .map((archivo) => `/${relative(".", archivo).split(sep).slice(0, -1).join("/")}`);
const delMenu = HREFS_DE_PANTALLAS_DEL_MENU.map((href) => href.split("?")[0] ?? "");

type Clasificacion = Readonly<{
  paginas: readonly string[];
  vuelve: Readonly<Record<string, string>>;
  ya: readonly string[];
  sin: Readonly<Record<string, string>>;
  menu: readonly string[];
}>;

/** La forma de una ruta: el nombre del dato no importa para saber si la pantalla existe. */
const forma = (ruta: string) => ruta.replaceAll(/\[[^\]]+\]/g, "[]");
/** El único dato que un destino toma de la consulta y no de la ruta. */
const DE_LA_CONSULTA = new Set(["/facturacion/comprobantes/por-cliente [cliente]"]);

function problemas({ paginas, vuelve, ya, sin, menu }: Clasificacion): readonly string[] {
  const fallas: string[] = [];
  const existentes = new Set(paginas);
  const formas = new Set(paginas.map(forma));
  for (const pagina of paginas) {
    const listas = [pagina in vuelve, ya.includes(pagina), pagina in sin].filter(Boolean).length;
    if (listas > 1) fallas.push(`${pagina}: está en más de una lista`);
    else if (listas === 0 && !menu.includes(pagina)) fallas.push(`${pagina}: sin clasificar`);
    else if (menu.includes(pagina) && !(pagina in vuelve) && listas > 0) {
      fallas.push(`${pagina}: está en el menú y además en una lista`);
    }
  }
  for (const listada of [...Object.keys(vuelve), ...ya, ...Object.keys(sin)]) {
    if (!existentes.has(listada)) fallas.push(`${listada}: la página no existe`);
  }
  for (const [pagina, destino] of Object.entries(vuelve)) {
    if (!formas.has(forma(destino))) fallas.push(`${pagina}: el destino ${destino} no existe`);
    for (const dato of destino.match(/\[[^\]]+\]/g) ?? []) {
      if (!pagina.includes(dato) && !DE_LA_CONSULTA.has(`${pagina} ${dato}`)) {
        fallas.push(`${pagina}: el destino pide ${dato} y la pantalla no lo tiene`);
      }
    }
  }
  return fallas;
}

const real: Clasificacion = {
  paginas,
  vuelve: VUELVE_A,
  ya: YA_VUELVEN,
  sin: SIN_VOLVER,
  menu: delMenu,
};

describe("volver en todas las pantallas", () => {
  it("toda página está clasificada y todo destino existe", () => {
    expect(paginas.length).toBeGreaterThan(200);
    expect(problemas(real)).toEqual([]);
  });

  it("falla con una página nueva sin clasificar (violación inyectada)", () => {
    expect(problemas({ ...real, paginas: [...paginas, "/ventas/nueva-sin-salida"] })).toEqual([
      "/ventas/nueva-sin-salida: sin clasificar",
    ]);
  });

  it("falla con un destino que no existe o que pide un dato que no hay (violación inyectada)", () => {
    expect(
      problemas({
        ...real,
        vuelve: { ...VUELVE_A, "/presupuestos/nuevo": "/presupuestos/[id]/no" },
      }),
    ).toEqual([
      "/presupuestos/nuevo: el destino /presupuestos/[id]/no no existe",
      "/presupuestos/nuevo: el destino pide [id] y la pantalla no lo tiene",
    ]);
  });
});
