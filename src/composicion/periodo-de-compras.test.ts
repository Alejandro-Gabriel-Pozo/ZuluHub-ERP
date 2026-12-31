import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err } from "../primitivas/resultado/resultado";
import { cargarElGastoPorRubro, exportarElGastoPorRubro } from "./gasto-por-rubro-web";
import { cargarElLibroIva, exportarElLibroIva } from "./libro-iva-web";

/** Cada rechazo del Libro IVA y del gasto por rubro se dice por su nombre, en la pantalla y en la descarga; la regla del período sigue siendo la del caso de uso. */
const CONTEXTO = { ahora: new Date("2026-12-31T12:00:00Z") } as unknown as ContextoOperativo;
const RESPUESTA = { registrar: () => undefined, azar: () => new Uint8Array(4) };

/** El caso de uso rechaza el período (su regla se prueba en `armar-libro-bordes.test.ts`); `error` fija otro rechazo. */
const consulta =
  (error = "PERIODO_INVALIDO") =>
  () =>
    Promise.resolve(err(error));
const dependencias = (error?: string) => {
  const c = consulta(error);
  return {
    consultas: () => ({
      libroIvaCompras: c,
      gastoPorRubroSucursalYMes: c,
      exportarGastoPorRubroSucursalYMes: c,
    }),
    respuesta: RESPUESTA,
  } as unknown as Parameters<typeof cargarElLibroIva>[0] &
    Parameters<typeof cargarElGastoPorRubro>[0];
};
const CAMINOS = [
  ["Libro IVA en pantalla", cargarElLibroIva],
  ["Libro IVA en Excel", exportarElLibroIva],
  ["gasto por rubro en pantalla", cargarElGastoPorRubro],
  ["gasto por rubro en Excel", exportarElGastoPorRubro],
] as const;

describe.each(CAMINOS)("%s", (_nombre, camino) => {
  const codigo = async (desde: string, hasta: string, error?: string) => {
    const r = await camino(dependencias(error), CONTEXTO, { desde, hasta });
    return r.ok ? "ok" : r.error.codigo;
  };

  it.each([
    ["2025-01-01", "2026-12-31", "STOCK_EXPORTACION_PERIODO_LARGO"],
    // Al revés NO puede decir «hasta 12 meses».
    ["2026-12-01", "2026-01-01", "VENTAS_PERIODO_INVERTIDO"],
    ["2026-02-30", "2026-03-31", "COMPRAS_FECHA_INVALIDA"],
    ["ayer", "2026-03-31", "COMPRAS_FECHA_INVALIDA"],
    // PREGUNTA PARA EL DUEÑO: el tope cuenta meses de calendario; del 15/01/2026 al 14/01/2027 la persona ve 12 meses y el sistema, 13. La regla no se cambió.
    ["2026-01-15", "2027-01-14", "STOCK_EXPORTACION_PERIODO_LARGO"],
  ])("de %s a %s es %s", async (desde, hasta, esperado) => {
    expect(await codigo(desde, hasta)).toBe(esperado);
  });
});

describe("el libro es de toda la empresa", () => {
  it.each([cargarElLibroIva, exportarElLibroIva])(
    "sin ver todas las sucursales no es «falta un permiso»",
    async (camino) => {
      const r = await camino(dependencias("SUCURSAL_FUERA_DE_ALCANCE"), CONTEXTO, {
        desde: "2026-01-01",
        hasta: "2026-01-31",
      });
      expect(r).toMatchObject({
        ok: false,
        error: { codigo: "COMPRAS_LIBRO_DE_TODA_LA_EMPRESA" },
      });
    },
  );
});
