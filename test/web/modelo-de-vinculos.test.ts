import { describe, expect, it } from "vitest";
import { armarLaTarifa } from "../../apps/web/ui/plantillas/reservas/modelo-de-tarifas";
import {
  armarLosVinculos,
  avisoDeAlcance,
  type VinculosDeLaFicha,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-vinculos";

/**
 * El modelo de «Sucursales vinculadas» (maqueta «Tarifas», DEC-RES-077). Previene: botones sin la oferta, ofrecer «Vincular» cuando algo lo impide sin decirlo, y avisos de precios que no
 * nombran la sucursal.
 */
const NADA: VinculosDeLaFicha = {
  cantidad: 0,
  vinculadas: [],
  candidatas: [],
  sinTipoDeEmpresa: [],
  faltan: {},
};
const VINCULADA: VinculosDeLaFicha = {
  cantidad: 2,
  vinculadas: [
    { tarifaId: "t-1", sucursal: "Centro", version: 2 },
    { tarifaId: "t-2", sucursal: "Lago", version: 3 },
  ],
  candidatas: [{ sucursalId: "s-3", nombre: "Sur", nombreOcupado: true }],
  sinTipoDeEmpresa: ["Cabaña", "Loft"],
  faltan: { "p-1": [{ sucursal: "Lago", tipos: ["Triple", "Suite"] }] },
};

describe("sucursales vinculadas", () => {
  it("con una sola sucursal y sin vínculo no hay sección; sin la oferta tampoco, si no está vinculada", () => {
    expect(armarLosVinculos(NADA, true)).toBeNull();
    expect(armarLosVinculos({ ...NADA, candidatas: VINCULADA.candidatas }, false)).toBeNull();
  });

  it("sin la oferta se ve con cuáles se comparte y ningún botón", () => {
    const v = armarLosVinculos(VINCULADA, false);
    expect(v?.vincular).toBeNull();
    expect(v?.filas.map((f) => [f.sucursal, f.desvincular])).toEqual([
      ["Centro", null],
      ["Lago", null],
    ]);
  });

  it("con la oferta: desvincular en cada una, y vincular dice qué lo impide con los textos aprobados", () => {
    const v = armarLosVinculos(VINCULADA, true);
    expect(v?.titulo).toBe("Sucursales vinculadas");
    expect(v?.filas.map((f) => f.desvincular)).toEqual(["Desvincular", "Desvincular"]);
    expect(v?.vincular?.impedimento).toBe("Asigná un tipo de la empresa a: Cabaña, Loft.");
    expect(v?.vincular?.opciones).toEqual([
      { sucursalId: "s-3", nombre: "Sur", impedimento: "Sur ya tiene una tarifa con ese nombre." },
    ]);
    expect(v?.quedaComoEsta).toBe("Queda como está y se edita por separado.");
  });

  it("el aviso de alcance sale solo si alcanza a más de una", () => {
    expect(avisoDeAlcance(0)).toBeNull();
    expect(avisoDeAlcance(1)).toBeNull();
    expect(avisoDeAlcance(2)).toBe("Se aplica a 2 sucursales.");
  });

  it("vinculada, cada temporada dice qué falta en cada sucursal", () => {
    const tarifa = armarLaTarifa(
      {
        id: "t-1",
        nombre: "Rack",
        redondeo: "100",
        pausada: false,
        compartida: true,
        version: 2,
        conceptos: [],
        temporadas: [
          {
            id: "p-1",
            desde: "2027-01-01",
            hasta: "2027-03-01",
            precios: {},
            sinPrecio: ["Se ignora: manda lo del grupo"],
            reglas: [],
          },
        ],
        casillas: null,
        vinculos: VINCULADA,
      },
      { crearTarifa: false, editarTarifa: true, pausarTarifa: false, reactivarTarifa: false },
      "/reservas/tarifas",
    );
    expect(tarifa.temporadas[0]?.faltan).toEqual(["Faltan precios: Lago: Triple, Suite"]);
    expect(tarifa.alcance).toBe("Se aplica a 2 sucursales.");
  });
});
