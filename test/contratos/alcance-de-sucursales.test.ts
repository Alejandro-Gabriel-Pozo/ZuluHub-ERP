import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { exigirAlcanceTotal as totalDeCarta } from "../../src/modulos/carta/casos-de-uso/comun";
import { exigirAlcanceTotal as totalDeCatalogo } from "../../src/modulos/catalogo/casos-de-uso/comun";
import { exigirAlcanceTotal as totalDePortal } from "../../src/modulos/portal/casos-de-uso/comun";
import { exigirAlcanceTotal as totalDeStock } from "../../src/modulos/stock/casos-de-uso/comun";
import { exigirAlcanceTotal as totalDeVentaSinEmision } from "../../src/modulos/venta_sin_emision/casos-de-uso/comun";
import { exigirAlcance as alcanceDeCaja } from "../../src/modulos/caja/casos-de-uso/comun";
import { exigirAlcance as alcanceDeComandas } from "../../src/modulos/comandas/casos-de-uso/comun";
import { exigirAlcance as alcanceDeSalon } from "../../src/modulos/salon/casos-de-uso/comun";
import { exigirAlcance as alcanceDeVentas } from "../../src/modulos/ventas/casos-de-uso/comun";
import {
  armarCrearRubroDeGasto,
  armarDesactivarRubroDeGasto,
} from "../../src/modulos/compras/casos-de-uso/rubros-de-gasto";
import type { DependenciasDeCompras } from "../../src/modulos/compras/casos-de-uso/contrato";

/**
 * Contrato transversal del alcance de sucursales (auditoría de invariantes del 18/12/2026, P6a; sin refactor). Cada módulo escribió SU copia de «lo de toda la
 * empresa exige alcance TODAS» (`exigirAlcanceTotal`, 6 copias) y de «solo opera en sus sucursales» (`exigirAlcance`, 4 copias). Esta prueba fija que las 10 dicen
 * lo mismo: con un alcance PARCIAL (una lista, aunque tenga la sucursal pedida, o vacía) cierran con `SUCURSAL_FUERA_DE_ALCANCE`; solo `"TODAS"` pasa lo de toda la
 * empresa, y una sucursal propia pasa lo de una sucursal. Previene: que una copia se debilite sola (p. ej. dejar pasar a un operador con UNA sucursal a crear un rubro,
 * un concepto o una carta que afectan a TODAS) sin que ninguna otra prueba lo vea. No unifica nada.
 */
const PROPIA = sucursalId("00000000-0000-4000-8000-0000000000a1");
const AJENA = sucursalId("00000000-0000-4000-8000-0000000000a2");
const CONTEXTO = {
  empresaId: "00000000-0000-4000-8000-0000000000e1",
  personaId: "00000000-0000-4000-8000-0000000000b1",
  ahora: new Date("2026-12-18T15:00:00Z"),
} as unknown as ContextoOperativo;

const txCon = (alcance: AlcanceDeSucursales) =>
  ({ autorizacion: { sucursalesDelActor: () => Promise.resolve(alcance) } }) as never;

const PARCIALES: readonly (readonly [string, AlcanceDeSucursales])[] = [
  ["una lista con la sucursal propia", [PROPIA]],
  ["una lista con otra sucursal", [AJENA]],
  ["una lista vacía (un operador sin asignaciones)", []],
];

describe("lo de TODA la empresa exige alcance TODAS (6 copias de exigirAlcanceTotal)", () => {
  const exportadas = [
    ["carta", totalDeCarta],
    ["catalogo", totalDeCatalogo],
    ["portal", totalDePortal],
    ["stock", totalDeStock],
    ["venta_sin_emision", totalDeVentaSinEmision],
  ] as const;

  describe.each(exportadas)("%s", (_modulo, exigir) => {
    it.each(PARCIALES)("con %s cierra con SUCURSAL_FUERA_DE_ALCANCE", async (_caso, alcance) => {
      expect(await exigir(txCon(alcance), CONTEXTO)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
    });
    it("con TODAS pasa", async () => {
      expect(await exigir(txCon("TODAS"), CONTEXTO)).toEqual({ ok: true, valor: null });
    });
  });

  describe("compras / rubros de gasto (la copia es privada: se prueba por los casos de uso que la usan)", () => {
    /** Una transacción con el actor GERENTE (módulos activos), la empresa operando y los rubros vacíos; anota si llegó a escribir. */
    function dependencias(alcance: AlcanceDeSucursales) {
      const escrituras: string[] = [];
      const tx = {
        autorizacion: {
          delActor: () =>
            Promise.resolve({
              rol: "GERENTE",
              modulosActivados: ["compras"],
              modulosHabilitados: ["compras"],
            }),
          sucursalesDelActor: () => Promise.resolve(alcance),
        },
        empresas: {
          obtener: () => Promise.resolve({ tenantId: "t1", estado: "ACTIVE" }),
        },
        tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
        rubrosDeGasto: {
          insertar: () => {
            escrituras.push("insertar");
            return Promise.resolve(undefined);
          },
          obtener: () => {
            escrituras.push("obtener");
            return Promise.resolve(null);
          },
          porNombreClave: () => Promise.resolve(null),
          desactivar: () => {
            escrituras.push("desactivar");
            return Promise.resolve(undefined);
          },
        },
        auditoria: { registrar: () => Promise.resolve() },
      };
      const deps = {
        reglas: REGLAS_DE_EMPRESA,
        transacciones: {
          ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => trabajo(tx),
        },
      } as unknown as DependenciasDeCompras;
      return { deps, escrituras };
    }
    const CREAR = {
      id: "00000000-0000-4000-8000-0000000000c1",
      nombre: "Limpieza",
    };
    const DESACTIVAR = { rubroId: "00000000-0000-4000-8000-0000000000c1" };

    it.each(PARCIALES)(
      "crear un rubro con %s cierra con SUCURSAL_FUERA_DE_ALCANCE y no escribe",
      async (_caso, alcance) => {
        const { deps, escrituras } = dependencias(alcance);
        const r = await armarCrearRubroDeGasto(deps)(CONTEXTO, CREAR as never);
        expect(r).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
        expect(escrituras).toEqual([]);
      },
    );

    it.each(PARCIALES)(
      "desactivar un rubro con %s cierra con SUCURSAL_FUERA_DE_ALCANCE y no escribe",
      async (_caso, alcance) => {
        const { deps, escrituras } = dependencias(alcance);
        const r = await armarDesactivarRubroDeGasto(deps)(CONTEXTO, DESACTIVAR as never);
        expect(r).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
        expect(escrituras).toEqual([]);
      },
    );

    it("con TODAS el alcance no frena: el caso llega a escribir", async () => {
      const { deps, escrituras } = dependencias("TODAS");
      const r = await armarCrearRubroDeGasto(deps)(CONTEXTO, CREAR as never);
      expect(r).not.toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      expect(escrituras).toContain("insertar");
    });
  });
});

describe("lo de UNA sucursal exige tenerla en el alcance (4 copias de exigirAlcance)", () => {
  const copias = [
    ["caja", alcanceDeCaja],
    ["ventas", alcanceDeVentas],
    ["comandas", alcanceDeComandas],
    ["salon", alcanceDeSalon],
  ] as const;

  describe.each(copias)("%s", (_modulo, exigir) => {
    it("con la sucursal propia en la lista pasa", async () => {
      expect(await exigir(txCon([PROPIA]) as never, CONTEXTO, PROPIA)).toEqual({
        ok: true,
        valor: null,
      });
    });
    it("con TODAS pasa cualquiera", async () => {
      expect(await exigir(txCon("TODAS") as never, CONTEXTO, AJENA)).toEqual({
        ok: true,
        valor: null,
      });
    });
    it.each([
      ["una lista que no la tiene", [AJENA]],
      ["una lista vacía", []],
    ] as const)("con %s cierra con SUCURSAL_FUERA_DE_ALCANCE", async (_caso, alcance) => {
      expect(await exigir(txCon(alcance) as never, CONTEXTO, PROPIA)).toEqual({
        ok: false,
        error: "SUCURSAL_FUERA_DE_ALCANCE",
      });
    });
  });
});
