import { describe, expect, it } from "vitest";
import {
  armarLasTarifas,
  armarLaTarifa,
  pasoParaMostrar,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-tarifas";

/**
 * El modelo de vista de «Tarifas» (DEC-RES-077). Previene: un botón sin la oferta de su acción, «Agregar tarifa» sin productos para elegir y un redondeo mostrado crudo.
 */
const TARIFA = {
  id: "t-1",
  temporadas: [
    { id: "p-1", desde: "2027-01-01", hasta: "2027-03-01", precios: {}, sinPrecio: [], reglas: [] },
    {
      id: "p-2",
      desde: "2027-04-01",
      hasta: "2027-04-02",
      precios: {},
      sinPrecio: ["Triple"],
      reglas: [],
    },
  ],
  casillas: null,
  nombre: "Rack",
  redondeo: "100",
  pausada: false,
  compartida: false,
  version: 3,
  vinculos: {
    cantidad: 0,
    vinculadas: [],
    candidatas: [],
    maximoAMarcar: 9,
    grupos: [],
    sinTipoDeEmpresa: [],
    faltan: {},
  },
  conceptos: [
    {
      id: "c-1",
      productoId: "prod-1",
      producto: "Alojamiento",
      rol: "BASE",
      cobro: "POR_ARMADO",
      incluido: false,
    },
    {
      id: "c-2",
      productoId: "prod-2",
      producto: "Desayuno",
      rol: "ADICIONAL",
      cobro: "POR_PERSONA_ADULTA",
      incluido: true,
    },
  ],
};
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

describe("los conceptos de la ficha", () => {
  it("cada uno dice rol, cómo se cobra y si va incluido; «Quitar» y «Agregar concepto» piden la oferta de editar", () => {
    const t = armarLaTarifa(TARIFA, TODAS, "/x", PRODUCTOS);
    expect(t.conceptos.map((c) => [c.producto, c.detalle, c.quitar])).toEqual([
      ["Alojamiento", ["Base", "Por armado"], true],
      ["Desayuno", ["Adicional", "Por persona adulta", "Incluido"], true],
    ]);
    expect(t.agregarConcepto?.productos).toEqual([{ valor: "p-1", etiqueta: "Alojamiento" }]);
    const sin = armarLaTarifa(TARIFA, { ...TODAS, editarTarifa: false }, "/x", PRODUCTOS);
    expect(sin.conceptos.every((c) => !c.quitar)).toBe(true);
    expect(sin.agregarConcepto).toBeNull();
    expect(armarLaTarifa(TARIFA, TODAS, "/x", []).agregarConcepto).toBeNull();
  });

  it("un concepto puede cobrarse por menor; el de la tarifa nueva no", () => {
    const t = armarLaTarifa(TARIFA, TODAS, "/x", PRODUCTOS).textos;
    expect(t.cobrosDeConcepto.map((c) => c.valor)).toContain("POR_MENOR");
    expect(t.cobros.map((c) => c.valor)).not.toContain("POR_MENOR");
  });

  it("un rol o un cobro que no se conoce falla: no se muestra crudo", () => {
    const rara = { ...TARIFA, conceptos: [{ ...TARIFA.conceptos[0]!, rol: "OTRO" }] };
    expect(() => armarLaTarifa(rara, TODAS, "/x")).toThrow(RangeError);
  });
});

describe("las temporadas de la ficha", () => {
  it("cada una dice sus fechas y noches; agregar y dar de baja piden la oferta de editar", () => {
    const t = armarLaTarifa(TARIFA, TODAS, "/x");
    expect(t.temporadas.map((p) => [p.fechas, p.darDeBaja])).toEqual([
      ["Del 01/01/2027 al 01/03/2027 · 59 noches", true],
      ["Del 01/04/2027 al 02/04/2027 · 1 noche", true],
    ]);
    expect(t.sinTemporadas).toBeNull();
    const sin = armarLaTarifa(
      { ...TARIFA, temporadas: [] },
      { ...TODAS, editarTarifa: false },
      "/x",
    );
    expect([sin.sinTemporadas, sin.agregarTemporada]).toEqual(["Todavía no hay temporadas.", null]);
  });

  it("«Última noche» queda con la marca para que la ventana la complete", () => {
    expect(armarLaTarifa(TARIFA, TODAS, "/x").textos.ultimaNoche).toBe("Última noche: {fecha}");
  });
});
