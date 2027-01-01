import { describe, expect, it } from "vitest";
import {
  DEVOLUCION_VACIA,
  INGRESO_VACIO,
  RUTA_DE_INGRESO_DE_DINERO,
  armarElPedidoDeAnulacionDeIngreso,
  armarElPedidoDeDevolucionDeIngreso,
  armarElPedidoDeIngreso,
  mediosDelIngresoListado,
  nombreDelMedioDelIngreso,
  pideDevolver,
  puedeDevolverElIngreso,
  puedeRegistrarElIngreso,
  seGestionaAfuera,
  tieneDevoluciones,
  tieneEfectivo,
} from "../../apps/web/ui/plantillas/caja/modelo-de-ingreso-de-dinero";

/** El modelo de «Ingreso de dinero»: cuándo se puede enviar y qué viaja al servidor. Previene: un importe cero o mal escrito que se envía y un pedido con un dato de más o de menos. */
const valores = {
  medioDePagoId: "m-ef",
  cuentaDeCobroId: "",
  importe: "250.50",
  concepto: "Seña",
  quienPago: "Persona de ejemplo",
};
const medio = { medioDePagoId: "m", tipo: "EFECTIVO", nombre: null, cuentas: [] };

describe("modelo del ingreso de dinero", () => {
  it("el formulario nace vacío y la ruta es la de la pantalla", () => {
    expect(INGRESO_VACIO).toEqual({
      medioDePagoId: "",
      cuentaDeCobroId: "",
      importe: "",
      concepto: "",
      quienPago: "",
    });
    expect(RUTA_DE_INGRESO_DE_DINERO).toBe("/caja/ingreso-de-dinero");
  });

  it("el medio se lee por su nombre propio; sin nombre (o vacío), por el de su tipo", () => {
    expect(nombreDelMedioDelIngreso(medio)).toBe("Efectivo");
    expect(nombreDelMedioDelIngreso({ ...medio, nombre: "" })).toBe("Efectivo");
    expect(nombreDelMedioDelIngreso({ ...medio, nombre: "Caja chica" })).toBe("Caja chica");
  });

  it("se puede enviar con un medio y un importe positivo de hasta dos decimales; con nada más", () => {
    for (const importe of ["1", "250.5", "250.50", "0.01", "10"]) {
      expect(puedeRegistrarElIngreso({ ...valores, importe }), importe).toBe(true);
    }
    for (const importe of ["", "0", "0.00", "00", "-1", "1.234", "1,5", " 1", "1 ", "a", "1."]) {
      expect(puedeRegistrarElIngreso({ ...valores, importe }), importe).toBe(false);
    }
    expect(puedeRegistrarElIngreso({ ...valores, medioDePagoId: "" })).toBe(false);
    expect(puedeRegistrarElIngreso({ ...valores, concepto: "", quienPago: "" })).toBe(true);
  });

  it("el pedido lleva exactamente lo que lee el servidor; sin cuenta elegida viaja null", () => {
    expect(armarElPedidoDeIngreso("clave-1", "caja-1", valores, false)).toEqual({
      claveDeIdempotencia: "clave-1",
      cajaId: "caja-1",
      medioDePagoId: "m-ef",
      cuentaDeCobroId: null,
      importe: "250.50",
      concepto: "Seña",
      quienPago: "Persona de ejemplo",
      confirmaSinIdentificar: false,
    });
    expect(
      armarElPedidoDeIngreso("c", "caja-1", { ...valores, cuentaDeCobroId: "cu-1" }, true),
    ).toMatchObject({ cuentaDeCobroId: "cu-1", confirmaSinIdentificar: true });
    expect(armarElPedidoDeAnulacionDeIngreso("clave-2", "ing-1", "Error")).toEqual({
      claveDeIdempotencia: "clave-2",
      movimientoDeDineroId: "ing-1",
      motivo: "Error",
    });
  });

  it("en la lista, cada medio con su nombre o el de su tipo, y su cuenta si la tiene", () => {
    const m = (medioTipo: string, medioNombre: string | null, cuentaNombre: string | null) => ({
      medioTipo,
      medioNombre,
      cuentaNombre,
    });
    const ingreso = (...medios: ReturnType<typeof m>[]) => ({
      id: "i",
      importe: { monto: "1.00" },
      concepto: null,
      quienPago: null,
      anulado: false,
      devuelto: { monto: "0.00" },
      medios,
    });
    expect(mediosDelIngresoListado(ingreso(m("EFECTIVO", null, null)))).toBe("Efectivo");
    expect(mediosDelIngresoListado(ingreso(m("EFECTIVO", "", "")))).toBe("Efectivo");
    expect(mediosDelIngresoListado(ingreso(m("TRANSFERENCIA", "Banco X", "Cuenta 1")))).toBe(
      "Banco X · Cuenta 1",
    );
    expect(mediosDelIngresoListado(ingreso(m("EFECTIVO", null, null), m("QR", null, "QR 1")))).toBe(
      "Efectivo, QR · QR 1",
    );
  });
});

describe("modelo de devolver un ingreso", () => {
  const devolucion = {
    medioDePagoId: "m-ef",
    cuentaDeCobroId: "",
    importe: "300.00",
    motivo: "Canceló",
  };

  it("la hoja nace vacía y se envía solo con medio, importe positivo y motivo", () => {
    expect(DEVOLUCION_VACIA).toEqual({
      medioDePagoId: "",
      cuentaDeCobroId: "",
      importe: "",
      motivo: "",
    });
    expect(puedeDevolverElIngreso(devolucion)).toBe(true);
    expect(puedeDevolverElIngreso({ ...devolucion, medioDePagoId: "" })).toBe(false);
    expect(puedeDevolverElIngreso({ ...devolucion, motivo: "   " })).toBe(false);
    for (const importe of ["", "0", "0.00", "-1", "1,5", "1.234"]) {
      expect(puedeDevolverElIngreso({ ...devolucion, importe })).toBe(false);
    }
  });

  it("el pedido lleva la clave, la caja y el ingreso; la cuenta vacía viaja como nula", () => {
    expect(armarElPedidoDeDevolucionDeIngreso("k", "c", "i", devolucion)).toEqual({
      claveDeIdempotencia: "k",
      cajaId: "c",
      ingresoId: "i",
      medioDePagoId: "m-ef",
      cuentaDeCobroId: null,
      importe: "300.00",
      motivo: "Canceló",
    });
    expect(
      armarElPedidoDeDevolucionDeIngreso("k", "c", "i", { ...devolucion, cuentaDeCobroId: "cu" })
        .cuentaDeCobroId,
    ).toBe("cu");
  });

  it("hay devoluciones solo si el importe devuelto no es cero", () => {
    const ingreso = (monto: string) => ({
      id: "i",
      importe: { monto: "500.00" },
      concepto: null,
      quienPago: null,
      anulado: false,
      devuelto: { monto },
      medios: [],
    });
    expect(tieneDevoluciones(ingreso("0.00"))).toBe(false);
    expect(tieneDevoluciones(ingreso("0.01"))).toBe(true);
    expect(tieneDevoluciones(ingreso("100.00"))).toBe(true);
  });

  it.each([
    ["un solo cobro en efectivo", ["EFECTIVO"], true],
    ["solo transferencia", ["TRANSFERENCIA"], false],
    ["efectivo primero entre varios", ["EFECTIVO", "TRANSFERENCIA", "QR"], true],
    ["efectivo último entre varios", ["TRANSFERENCIA", "QR", "EFECTIVO"], true],
    ["todos en efectivo", ["EFECTIVO", "EFECTIVO"], true],
    ["ningún cobro", [], false],
  ])("pide el permiso de devolver si algún cobro fue en efectivo: %s", (_caso, tipos, esperado) => {
    const ingreso = {
      id: "i",
      importe: { monto: "500.00" },
      concepto: null,
      quienPago: null,
      anulado: false,
      devuelto: { monto: "0.00" },
      medios: tipos.map((medioTipo) => ({ medioTipo, medioNombre: null, cuentaNombre: null })),
    };
    expect(tieneEfectivo(ingreso)).toBe(esperado);
  });

  const listado = (medioTipo: string, cambios: Record<string, unknown> = {}) => ({
    id: "i",
    importe: { monto: "500.00" },
    concepto: null,
    quienPago: null,
    anulado: false,
    devuelto: { monto: "0.00" },
    medios: [{ medioTipo, medioNombre: null, cuentaNombre: null }],
    ...cambios,
  });

  it.each([
    ["efectivo sin dato de quién lo cargó", "EFECTIVO", {}, true],
    ["efectivo que no cargó hoy quien mira", "EFECTIVO", { propioDeHoy: false }, true],
    ["efectivo propio y de hoy", "EFECTIVO", { propioDeHoy: true }, false],
    ["transferencia ajena", "TRANSFERENCIA", { propioDeHoy: false }, false],
    ["transferencia propia", "TRANSFERENCIA", { propioDeHoy: true }, false],
  ])("anular pide el permiso de devolver: %s", (_caso, tipo, cambios, esperado) => {
    expect(pideDevolver(listado(tipo, cambios))).toBe(esperado);
  });

  it.each([
    ["nada dicho", {}, false],
    ["ni reserva ni cuenta corriente", { deReserva: false, deCuentaCorriente: false }, false],
    ["de una reserva", { deReserva: true }, true],
    ["de cuenta corriente", { deCuentaCorriente: true }, true],
    ["de las dos", { deReserva: true, deCuentaCorriente: true }, true],
    ["de reserva y no de cuenta", { deReserva: true, deCuentaCorriente: false }, true],
    ["de cuenta y no de reserva", { deReserva: false, deCuentaCorriente: true }, true],
  ])("lo gestiona otra pantalla: %s", (_caso, cambios, esperado) => {
    expect(seGestionaAfuera(listado("EFECTIVO", cambios))).toBe(esperado);
  });
});
