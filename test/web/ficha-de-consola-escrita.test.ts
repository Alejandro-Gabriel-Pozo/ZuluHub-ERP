import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO_DE_PLATAFORMA } from "../../src/capacidades/permisos/plataforma";
import {
  FICHA_DE_EMPRESAS_DE_CONSOLA,
  FICHA_DE_INGRESO_A_LA_CONSOLA,
  FICHA_DE_PLAN_DE_UNA_EMPRESA_DE_CONSOLA,
  FICHA_DE_SEGUNDO_FACTOR_DE_CONSOLA,
} from "../../src/capacidades/pantallas/ficha-de-consola-empresas-e-ingreso";
import {
  FICHA_DE_LISTAS_DE_CONSOLA,
  FICHA_DE_SUBMARCAS_DE_CONSOLA,
} from "../../src/capacidades/pantallas/ficha-de-consola-listas-y-submarcas";
import type { FichaDeConsolaEscrita } from "../../src/capacidades/pantallas/tipos-de-ficha-de-consola-escrita";

/**
 * Las fichas de la consola con textos escritos no se desfasan de la realidad: sus archivos existen, cada botón y texto está en ellos, los campos son exactamente los que piden,
 * las acciones existen y cada ruta tiene su página. Previene: un campo nuevo sin declarar, un botón con una acción que no existe o una ruta que se mueve sin que la ficha lo note.
 */
const FICHAS: Readonly<Record<string, FichaDeConsolaEscrita>> = {
  empresas: FICHA_DE_EMPRESAS_DE_CONSOLA,
  plan: FICHA_DE_PLAN_DE_UNA_EMPRESA_DE_CONSOLA,
  ingreso: FICHA_DE_INGRESO_A_LA_CONSOLA,
  segundoFactor: FICHA_DE_SEGUNDO_FACTOR_DE_CONSOLA,
  listas: FICHA_DE_LISTAS_DE_CONSOLA,
  submarcas: FICHA_DE_SUBMARCAS_DE_CONSOLA,
};
const ACCIONES: ReadonlySet<string> = new Set(
  Object.values(CATALOGO_DE_PLATAFORMA).flatMap((m) => Object.keys(m.acciones)),
);

describe.each(Object.entries(FICHAS))("ficha de la consola: %s", (_nombre, ficha) => {
  const codigo = () => ficha.archivos.map((a) => readFileSync(a, "utf8")).join("\n");

  it("cada ruta tiene su página entre los archivos, y todos existen", () => {
    for (const ruta of ficha.rutas) {
      const pagina = `apps/plataforma/app${ruta === "/" ? "" : ruta}/page.tsx`;
      expect(ficha.archivos).toContain(pagina);
    }
    expect(() => codigo()).not.toThrow();
  });

  it("los campos declarados son exactamente los que piden esos archivos", () => {
    const pedidos = [...codigo().matchAll(/\bdato="([a-z0-9-]+)"/g)].map((m) => m[1] ?? "");
    expect([...ficha.campos].sort()).toEqual([...new Set(pedidos)].sort());
  });

  it("cada botón y cada texto declarado está en los archivos, y las acciones existen", () => {
    const plano = codigo().replace(/\s+/g, " ");
    for (const texto of [...ficha.botones.map((b) => b.texto), ...ficha.textosSinClave]) {
      expect(plano, texto).toContain(texto);
    }
    for (const b of ficha.botones) {
      if ("envia" in b.hace) expect(ACCIONES, b.texto).toContain(b.hace.envia);
    }
    if (Array.isArray(ficha.acceso))
      for (const accion of ficha.acceso) expect(ACCIONES).toContain(accion);
  });
});
