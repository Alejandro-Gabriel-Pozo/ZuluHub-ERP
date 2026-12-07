import { describe, expect, it } from "vitest";
import { entradaDeSalidaDeDinero } from "./entradas-de-sesion-de-caja";

/**
 * La frontera de la salida de dinero (GS-CAJA): el rubro y la sucursal imputada son opcionales (ausentes, vacíos o `null` son «ninguno»); la empresa y la sucursal de la caja no se leen del pedido.
 * Qué categoría los exige o los rechaza lo decide el dominio, no esta capa.
 */
const BASE = {
  claveDeIdempotencia: "11111111-1111-4111-8111-111111111111",
  cajaId: "22222222-2222-4222-8222-222222222222",
  medioDePagoId: "33333333-3333-4333-8333-333333333333",
  cuentaDeCobroId: null,
  categoria: "GASTO_MENOR",
  importe: "10.50",
  motivo: "Hielo",
  quienRecibio: "Pérez",
  referencia: "",
};

describe("entradaDeSalidaDeDinero: rubro y sucursal imputada", () => {
  it("sin rubro ni sucursal (ausentes, vacíos o null) quedan sin definir", () => {
    for (const extra of [
      {},
      { rubroId: "", sucursalImputadaId: "  " },
      { rubroId: null, sucursalImputadaId: null },
    ]) {
      const r = entradaDeSalidaDeDinero({ ...BASE, ...extra });
      expect(r.ok && r.valor.rubroId).toBeUndefined();
      expect(r.ok && r.valor.sucursalImputadaId).toBeUndefined();
    }
  });

  it("con rubro y sucursal los pasa tal cual", () => {
    const r = entradaDeSalidaDeDinero({ ...BASE, rubroId: "rubro-1", sucursalImputadaId: "suc-2" });
    expect(r.ok && r.valor).toMatchObject({ rubroId: "rubro-1", sucursalImputadaId: "suc-2" });
  });

  it("no toma la empresa ni la sucursal de la caja del pedido", () => {
    const r = entradaDeSalidaDeDinero({ ...BASE, empresaId: "otra", sucursalId: "otra" });
    expect(r.ok && Object.keys(r.valor)).not.toContain("empresaId");
    expect(r.ok && Object.keys(r.valor)).not.toContain("sucursalId");
  });

  it("un rubro que no es texto es un pedido mal formado", () => {
    expect(entradaDeSalidaDeDinero({ ...BASE, rubroId: 5 }).ok).toBe(false);
    expect(entradaDeSalidaDeDinero({ ...BASE, sucursalImputadaId: { id: 1 } }).ok).toBe(false);
  });
});
