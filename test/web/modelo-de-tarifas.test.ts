import { describe, expect, it } from "vitest";
import {
  armarLasTarifas,
  armarLaTarifa,
  pasoParaMostrar,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-tarifas";

/**
 * El modelo de vista de «Tarifas» (DEC-RES-077). Previene: un botón sin la oferta de su acción, «Agregar tarifa» sin productos para elegir y un redondeo mostrado crudo.
 */
const TARIFA = { id: "t-1", nombre: "Rack", redondeo: "100", pausada: false, version: 3 };
const TODAS = { crearTarifa: true, editarTarifa: true, pausarTarifa: true, reactivarTarifa: true };
const NINGUNA = {
  crearTarifa: false,
  editarTarifa: false,
  pausarTarifa: false,
  reactivarTarifa: false,
};
const PRODUCTOS = [{ id: "p-1", nombre: "Alojamiento" }];

describe("la lista de tarifas", () => {
  it("cada fila lleva su enlace, el redondeo como importe y la marca de pausada", () => {
    const lista = armarLasTarifas([TARIFA, { ...TARIFA, id: "t-2", pausada: true }], [], NINGUNA);
    expect(lista.filas.map((f) => [f.href, f.detalle, f.pausada])).toEqual([
      ["/reservas/tarifas/tarifa?id=t-1", `Redondeo ${pasoParaMostrar("100")}`, null],
      ["/reservas/tarifas/tarifa?id=t-2", `Redondeo ${pasoParaMostrar("100")}`, "Pausada"],
    ]);
    expect(lista.vacio).toBeNull();
    expect(lista.agregar).toBeNull();
  });

  it("sin tarifas dice que no hay; agregar pide la oferta Y productos", () => {
    expect(armarLasTarifas([], PRODUCTOS, TODAS).vacio).toBe("Todavía no hay tarifas.");
    expect(armarLasTarifas([], PRODUCTOS, TODAS).agregar?.productos).toEqual([
      { valor: "p-1", etiqueta: "Alojamiento" },
    ]);
    expect(armarLasTarifas([], [], TODAS).agregar).toBeNull();
    expect(armarLasTarifas([], PRODUCTOS, NINGUNA).agregar).toBeNull();
  });

  it("el concepto base no puede ser por menor", () => {
    expect(armarLasTarifas([], PRODUCTOS, TODAS).textos.cobros.map((c) => c.valor)).toEqual([
      "POR_ARMADO",
      "POR_CANTIDAD_DE_ADULTOS",
      "POR_PERSONA_ADULTA",
    ]);
  });
});

describe("la ficha de una tarifa", () => {
  it("activa ofrece «Pausar»; pausada, «Reactivar»; cada uno con SU oferta", () => {
    const activa = armarLaTarifa(TARIFA, TODAS, "/reservas/tarifas");
    expect(activa.estado).toEqual({ texto: "Pausar", reactivar: false });
    const pausada = armarLaTarifa({ ...TARIFA, pausada: true }, TODAS, "/reservas/tarifas");
    expect(pausada.estado).toEqual({ texto: "Reactivar", reactivar: true });
    expect(armarLaTarifa(TARIFA, { ...TODAS, pausarTarifa: false }, "/x").estado).toBeNull();
    expect(
      armarLaTarifa({ ...TARIFA, pausada: true }, { ...TODAS, reactivarTarifa: false }, "/x")
        .estado,
    ).toBeNull();
  });

  it("sin ofertas no hay ningún botón", () => {
    const t = armarLaTarifa(TARIFA, NINGUNA, "/reservas/tarifas");
    expect([t.editar, t.estado]).toEqual([null, null]);
  });
});
