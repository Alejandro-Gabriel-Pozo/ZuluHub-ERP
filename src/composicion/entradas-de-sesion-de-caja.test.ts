import { describe, expect, it } from "vitest";
import { DENOMINACIONES_DE_BILLETES } from "../modulos/caja/publico";
import {
  entradaDeAjusteDeCaja,
  entradaDeAnulacionDeMovimiento,
  entradaDeApertura,
  entradaDeCancelacionDeCierre,
  entradaDeCierreDeCaja,
  entradaDeDeclaracionDeConteo,
  entradaDeMovimientoDeCaja,
  entradaDeSalidaDeDinero,
  entradaDeSesionDeCaja,
} from "./entradas-de-sesion-de-caja";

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

/** Lo que devuelve la frontera cuando acepta; si rechaza, la prueba falla. */
function valor<T>(r: Readonly<{ ok: true; valor: T }> | Readonly<{ ok: false }>): T {
  if (!r.ok) throw new Error("se esperaba un pedido válido");
  return r.valor;
}
const CLAVE = BASE.claveDeIdempotencia;
const ID = BASE.cajaId;
const pesos = (monto: string) => ({ moneda: "ARS", monto });
/** Cada cambio, aplicado a un pedido válido, lo tiene que volver inaceptable. */
function rechaza(
  entrada: (crudo: unknown) => Readonly<{ ok: boolean }>,
  valido: Readonly<Record<string, unknown>>,
  cambios: readonly Readonly<Record<string, unknown>>[],
): void {
  expect(entrada(valido).ok).toBe(true);
  for (const cambio of cambios) {
    expect(entrada({ ...valido, ...cambio }).ok, JSON.stringify(cambio)).toBe(false);
  }
}
const MONTOS_MAL_ESCRITOS = ["-5", "+5", "1,5", "1.", ".5", "1e3", " 5", "5 ", "", "a5", "5a"];

describe("abrir la caja y consultar la sesión", () => {
  const apertura = { claveDeIdempotencia: CLAVE, cajaId: null, fondoInicial: "500" };

  it("el fondo inicial sale en pesos; sin caja elegida viaja null", () => {
    expect(valor(entradaDeApertura({ ...apertura, empresaId: "otra" }))).toEqual({
      claveDeIdempotencia: CLAVE,
      cajaId: null,
      fondoInicial: pesos("500"),
    });
    expect(valor(entradaDeApertura({ ...apertura, cajaId: ID })).cajaId).toBe(ID);
  });

  it("un fondo con signo, con coma o mal escrito se rechaza, y sin clave no se abre", () => {
    rechaza(entradaDeApertura, apertura, [
      ...MONTOS_MAL_ESCRITOS.map((fondoInicial) => ({ fondoInicial })),
      { claveDeIdempotencia: undefined },
    ]);
  });

  it("la sesión se pide solo por su id", () => {
    expect(valor(entradaDeSesionDeCaja({ sesionId: ID, cajaId: "otra" }))).toEqual({
      sesionId: ID,
    });
    rechaza(entradaDeSesionDeCaja, { sesionId: ID }, [{ sesionId: undefined }]);
  });
});

describe("contar y cerrar la caja", () => {
  const billete = { denominacion: DENOMINACIONES_DE_BILLETES[0], cantidad: 3 };
  const otro = { medioDePagoId: ID, cuentaDeCobroId: null, contado: "1500.50" };
  const cierre = {
    sesionId: ID,
    conteo: { billetes: [billete], monedas: "35.50" },
    otros: [otro],
    conformeGeneral: true,
    observacion: "Faltó cambio",
  };

  it("el conteo y los otros medios salen en pesos", () => {
    expect(valor(entradaDeCierreDeCaja(cierre))).toEqual({
      sesionId: ID,
      conteo: { billetes: [billete], monedas: pesos("35.50") },
      otros: [{ medioDePagoId: ID, cuentaDeCobroId: null, contado: pesos("1500.50") }],
      conformeGeneral: true,
      observacion: "Faltó cambio",
    });
  });

  it("sin monedas escritas cuentan como cero; sin conteo viaja null (lo rechaza el dominio)", () => {
    const sinMonedas = { ...cierre, conteo: { billetes: [], monedas: "" } };
    expect(valor(entradaDeCierreDeCaja(sinMonedas)).conteo?.monedas).toEqual(pesos("0.00"));
    expect(valor(entradaDeCierreDeCaja({ ...cierre, conteo: null })).conteo).toBeNull();
  });

  it("la observación en blanco, ausente o null es «ninguna»", () => {
    for (const observacion of ["", "   ", null, undefined]) {
      expect(valor(entradaDeCierreDeCaja({ ...cierre, observacion })).observacion).toBeNull();
    }
  });

  it("rechaza montos mal escritos y pedidos desmesurados", () => {
    const billetesDeMas = Array.from(
      { length: DENOMINACIONES_DE_BILLETES.length + 1 },
      () => billete,
    );
    rechaza(entradaDeCierreDeCaja, cierre, [
      { conteo: { billetes: [], monedas: "-1" } },
      { conteo: { billetes: billetesDeMas, monedas: "" } },
      { conteo: { billetes: [{ denominacion: 1.5, cantidad: 1 }], monedas: "" } },
      { conteo: { billetes: [{ denominacion: 100 }], monedas: "" } },
      { otros: [{ ...otro, contado: "" }] },
      { otros: Array.from({ length: 101 }, () => otro) },
      { conformeGeneral: "si" },
    ]);
    expect(
      entradaDeCierreDeCaja({ ...cierre, otros: Array.from({ length: 100 }, () => otro) }).ok,
    ).toBe(true);
  });
});

describe("movimientos, ajustes y anulaciones", () => {
  const movimiento = {
    claveDeIdempotencia: CLAVE,
    sesionId: ID,
    sentido: "EGRESO",
    importe: "200",
    motivo: "Cambio",
  };
  const ajuste = { ...movimiento, medioDePagoId: ID, cuentaDeCobroId: null, sentido: "FALTA" };

  it("un movimiento lleva su sentido y el importe en pesos, sin signo", () => {
    expect(valor(entradaDeMovimientoDeCaja(movimiento))).toEqual({
      ...movimiento,
      importe: pesos("200"),
    });
    expect(valor(entradaDeMovimientoDeCaja({ ...movimiento, sentido: "INGRESO" })).sentido).toBe(
      "INGRESO",
    );
    rechaza(entradaDeMovimientoDeCaja, movimiento, [
      { sentido: "OTRO" },
      { importe: "-200" },
      { claveDeIdempotencia: undefined },
    ]);
  });

  it("en un ajuste el signo lo pone el sentido: «Falta» resta y «Sobra» suma", () => {
    expect(valor(entradaDeAjusteDeCaja(ajuste))).toEqual({
      claveDeIdempotencia: CLAVE,
      sesionId: ID,
      medioDePagoId: ID,
      cuentaDeCobroId: null,
      importe: pesos("-200"),
      motivo: "Cambio",
    });
    expect(valor(entradaDeAjusteDeCaja({ ...ajuste, sentido: "SOBRA" })).importe).toEqual(
      pesos("200"),
    );
  });

  it("el navegador no puede mandar el signo ni otro sentido", () => {
    rechaza(entradaDeAjusteDeCaja, ajuste, [
      { importe: "-200" },
      { sentido: "SOBRA", importe: "-200" },
      { sentido: "EGRESO" },
    ]);
  });

  it("anular un movimiento lleva clave, movimiento y motivo, y nada más", () => {
    const anulacion = { claveDeIdempotencia: CLAVE, movimientoId: ID, motivo: "Error" };
    expect(valor(entradaDeAnulacionDeMovimiento({ ...anulacion, empresaId: "otra" }))).toEqual(
      anulacion,
    );
    rechaza(entradaDeAnulacionDeMovimiento, anulacion, [
      { motivo: undefined },
      { movimientoId: undefined },
    ]);
  });
});

describe("la salida de dinero completa", () => {
  it("sale en pesos, con quién recibió como tercero y la referencia", () => {
    expect(valor(entradaDeSalidaDeDinero({ ...BASE, referencia: "F-12" }))).toEqual({
      claveDeIdempotencia: CLAVE,
      cajaId: ID,
      medioDePagoId: BASE.medioDePagoId,
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: pesos("10.50"),
      motivo: "Hielo",
      tercero: { nombre: "Pérez" },
      referencia: "F-12",
      rubroId: undefined,
      sucursalImputadaId: undefined,
    });
  });

  it("sin quién recibió ni referencia no hay tercero ni referencia", () => {
    const v = valor(entradaDeSalidaDeDinero({ ...BASE, quienRecibio: " ", referencia: null }));
    expect(v.tercero).toBeNull();
    expect(v.referencia).toBeUndefined();
    rechaza(entradaDeSalidaDeDinero, BASE, [{ importe: "-10" }, { cajaId: undefined }]);
  });
});

describe("cancelar el cierre y confirmar el conteo", () => {
  const billete = { denominacion: 1000, cantidad: 2 };
  const otro = { medioDePagoId: ID, cuentaDeCobroId: ID, contado: "1500.50" };
  const contado = { conteo: { billetes: [billete], monedas: "" }, otros: [otro] };
  const declaracion = {
    sesionId: ID,
    intento: CLAVE,
    declaracionesVistas: 1,
    conteo: { billetes: [billete], monedas: "35.50" },
    otros: [otro],
  };
  const mal = (campo: string) => ({
    ok: false,
    error: { codigo: "FISCAL_DATOS_INVALIDOS", campo },
  });

  it("cancelar lleva la sesión y, si había algo escrito, lo contado; nada más", () => {
    expect(valor(entradaDeCancelacionDeCierre({ sesionId: ID, empresaId: "otra" }))).toStrictEqual({
      sesionId: ID,
    });
  });

  it("lo contado al cancelar sale con las monedas en blanco como cero y sin «conforme»", () => {
    expect(
      valor(
        entradaDeCancelacionDeCierre({
          sesionId: ID,
          contado: { ...contado, conformeGeneral: true, observacion: "x" },
        }),
      ),
    ).toStrictEqual({
      sesionId: ID,
      contado: { conteo: { billetes: [billete], monedas: "0.00" }, otros: [otro] },
    });
    expect(
      valor(entradaDeCancelacionDeCierre({ sesionId: ID, contado: { conteo: null, otros: [] } })),
    ).toStrictEqual({ sesionId: ID, contado: { conteo: null, otros: [] } });
  });

  it("rechaza una cancelación sin sesión o con lo contado mal formado", () => {
    expect(entradaDeCancelacionDeCierre({})).toStrictEqual(mal("sesionId"));
    expect(entradaDeCancelacionDeCierre({ sesionId: ID, contado: { otros: [] } })).toStrictEqual(
      mal("contado.conteo"),
    );
    expect(entradaDeCancelacionDeCierre({ sesionId: ID, contado: { conteo: null } })).toStrictEqual(
      mal("contado.otros"),
    );
  });

  it("confirmar el conteo sale en pesos, con la clave y cuántos había, y sin nada más", () => {
    expect(
      valor(
        entradaDeDeclaracionDeConteo({
          ...declaracion,
          conformeGeneral: true,
          observacion: "x",
          empresaId: "otra",
        }),
      ),
    ).toStrictEqual({
      sesionId: ID,
      intento: CLAVE,
      declaracionesVistas: 1,
      conteo: { billetes: [billete], monedas: pesos("35.50") },
      otros: [{ medioDePagoId: ID, cuentaDeCobroId: ID, contado: pesos("1500.50") }],
    });
    expect(
      valor(entradaDeDeclaracionDeConteo({ ...declaracion, conteo: null, otros: [] })),
    ).toStrictEqual({
      sesionId: ID,
      intento: CLAVE,
      declaracionesVistas: 1,
      conteo: null,
      otros: [],
    });
  });

  it.each([
    ["sesionId", { sesionId: undefined }],
    ["sesionId", { sesionId: "no-es-un-id" }],
    ["intento", { intento: undefined }],
    ["intento", { intento: "corta" }],
    ["declaracionesVistas", { declaracionesVistas: undefined }],
    ["declaracionesVistas", { declaracionesVistas: -1 }],
    ["conteo", { conteo: undefined }],
    ["conteo.billetes", { conteo: { monedas: "" } }],
    ["conteo.monedas", { conteo: { billetes: [] } }],
    ["conteo.billetes.denominacion", { conteo: { billetes: [{ cantidad: 1 }], monedas: "" } }],
    ["conteo.billetes.cantidad", { conteo: { billetes: [{ denominacion: 100 }], monedas: "" } }],
    ["otros", { otros: undefined }],
    ["otros.medioDePagoId", { otros: [{ ...otro, medioDePagoId: "x" }] }],
    ["otros.cuentaDeCobroId", { otros: [{ ...otro, cuentaDeCobroId: undefined }] }],
    ["otros.contado", { otros: [{ ...otro, contado: "1,5" }] }],
  ])("rechaza el pedido mal formado en «%s»", (campo, cambio) => {
    expect(entradaDeDeclaracionDeConteo({ ...declaracion, ...cambio })).toStrictEqual(mal(campo));
  });

  it("acota los billetes y las líneas que acepta", () => {
    const billetes = (cuantos: number) => ({
      ...declaracion,
      conteo: { billetes: Array.from({ length: cuantos }, () => billete), monedas: "" },
    });
    const lineas = (cuantas: number) => ({
      ...declaracion,
      otros: Array.from({ length: cuantas }, () => otro),
    });
    expect(entradaDeDeclaracionDeConteo(billetes(DENOMINACIONES_DE_BILLETES.length)).ok).toBe(true);
    expect(
      entradaDeDeclaracionDeConteo(billetes(DENOMINACIONES_DE_BILLETES.length + 1)),
    ).toStrictEqual(mal("conteo.billetes"));
    expect(entradaDeDeclaracionDeConteo(lineas(100)).ok).toBe(true);
    expect(entradaDeDeclaracionDeConteo(lineas(101))).toStrictEqual(mal("otros"));
  });

  it("el cierre exige cada campo, y lo dice", () => {
    const cierre = {
      sesionId: ID,
      conteo: null,
      otros: [],
      conformeGeneral: false,
      observacion: null,
    };
    expect(entradaDeCierreDeCaja(cierre).ok).toBe(true);
    for (const campo of ["sesionId", "conteo", "otros", "conformeGeneral"]) {
      expect(entradaDeCierreDeCaja({ ...cierre, [campo]: undefined })).toStrictEqual(mal(campo));
    }
  });
});
