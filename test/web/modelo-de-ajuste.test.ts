import { describe, expect, it } from "vitest";
import {
  armarElPedidoDelAjuste,
  porcentajesIniciales,
} from "../../apps/web/ui/plantillas/compras/gastos/modelo-de-ajuste";
import { SIN_SUCURSAL } from "../../apps/web/ui/plantillas/compras/gastos/modelo-de-nuevo-gasto";

const ID = "5d5d5d5d-1111-4222-8333-444444444444";
const CENTRO = "9c9c9c9c-1111-4222-8333-444444444444";
const NORTE = "9d9d9d9d-1111-4222-8333-444444444444";

describe("modelo de «Ajustar imputación»", () => {
  it("parte del reparto vigente: un valor por sucursal y «sin sucursal» con su clave", () => {
    expect(
      porcentajesIniciales([
        { sucursalId: CENTRO, porcentaje: "60.00" },
        { sucursalId: null, porcentaje: "40.00" },
      ]),
    ).toEqual({ [CENTRO]: "60.00", [SIN_SUCURSAL]: "40.00" });
  });

  it("el pedido lleva solo el reparto escrito (las filas en blanco no viajan), el motivo y el ajuste que se vio; sin motivo o sin porcentajes no hay pedido", () => {
    expect(
      armarElPedidoDelAjuste(
        ID,
        2,
        { [CENTRO]: " 60 ", [NORTE]: "40", [SIN_SUCURSAL]: "" },
        "El medidor es compartido",
      ),
    ).toEqual({
      comprobanteId: ID,
      sobreAjuste: 2,
      motivo: "El medidor es compartido",
      imputaciones: [
        { sucursalId: CENTRO, porcentaje: "60" },
        { sucursalId: NORTE, porcentaje: "40" },
      ],
    });
    expect(armarElPedidoDelAjuste(ID, 0, { [CENTRO]: "100" }, "   ")).toBeNull();
    expect(armarElPedidoDelAjuste(ID, 0, { [CENTRO]: "" }, "Motivo")).toBeNull();
    expect(armarElPedidoDelAjuste(ID, 0, {}, "Motivo")).toBeNull();
    // «sin sucursal» viaja como null.
    expect(
      armarElPedidoDelAjuste(ID, 0, { [SIN_SUCURSAL]: "100" }, "Motivo")?.imputaciones,
    ).toEqual([{ sucursalId: null, porcentaje: "100" }]);
  });
});
