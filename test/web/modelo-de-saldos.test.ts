import { describe, expect, it } from "vitest";
import {
  armarElDesglose,
  armarLaLista,
  armarLasFacturasAPagar,
  armarLosMovimientos,
  enCentavos,
  fechaYHoraDeArgentina,
  ordenDeLaDireccion,
  ordenarLaLista,
  type FacturaAPagarDeLaCuenta,
  type MovimientoDeLaCuenta,
  type ProveedorConSaldoParaLaLista,
} from "../../apps/web/ui/plantillas/compras/cuenta/modelo-de-saldos";
import { textosDeSaldos } from "../../apps/web/ui/plantillas/compras/cuenta/textos-de-saldos";

const t = textosDeSaldos();
const proveedor = (
  id: string,
  nombre: string | null,
  aPagar: string,
  vencidas = 0,
  vencido = "0.00",
  aFavor = "0.00",
): ProveedorConSaldoParaLaLista => ({
  proveedorId: id,
  nombre,
  aPagar,
  aFavor,
  saldo: aPagar,
  vencido,
  vencidas,
});

describe("la lista de proveedores con saldo", () => {
  const filas = [
    proveedor("a", "Distribuidora Del Sur", "9000.00", 1, "3000.00"),
    proveedor("b", "Frigorífico Los Andes", "4400.00", 2, "700.00", "10.00"),
    proveedor("c", "Panadería La Espiga", "0.00", 0, "0.00", "3500.00"),
    proveedor("d", null, "4400.00", 2, "700.00"),
  ];

  it("el orden de la dirección es uno de los dos; cualquier otra cosa vuelve a «Debemos»", () => {
    expect(ordenDeLaDireccion("vencidas")).toBe("vencidas");
    expect(ordenDeLaDireccion("debemos")).toBe("debemos");
    for (const valor of [undefined, "", "SALDO", "nombre", ["vencidas"]]) {
      expect(ordenDeLaDireccion(valor)).toBe("debemos");
    }
  });

  it("por «Debemos»: de lo que más se debe a lo que menos; el empate, por nombre y el sin nombre al final", () => {
    expect(ordenarLaLista(filas, "debemos").map((f) => f.proveedorId)).toEqual([
      "a",
      "b",
      "d",
      "c",
    ]);
  });

  it("por «vencida»: de más facturas vencidas a menos; a igual cantidad, por lo vencido", () => {
    const orden = ordenarLaLista(
      [...filas, proveedor("e", "Ñandú", "100.00", 2, "900.00")],
      "vencidas",
    );
    expect(orden.map((f) => f.proveedorId)).toEqual(["e", "b", "d", "a", "c"]);
  });

  it("no cambia la lista recibida y el orden es el mismo en cada lectura", () => {
    const antes = filas.map((f) => f.proveedorId);
    const una = ordenarLaLista(filas, "debemos").map((f) => f.proveedorId);
    const otra = ordenarLaLista([...filas].reverse(), "debemos").map((f) => f.proveedorId);
    expect(filas.map((f) => f.proveedorId)).toEqual(antes);
    expect(otra).toEqual(una);
  });

  it("cada fila lleva el nombre completo, lo que se debe, lo que queda a favor (o nada) y las vencidas", () => {
    const [primera, segunda] = armarLaLista(filas, "debemos");
    expect(primera).toEqual({
      proveedorId: "a",
      nombre: "Distribuidora Del Sur",
      debemos: "$ 9.000,00",
      aFavor: null,
      vencidas: 1,
    });
    expect(segunda).toMatchObject({ aFavor: "$ 10,00", vencidas: 2 });
    expect(armarLaLista([proveedor("z", null, "1.00")], "debemos")[0]?.nombre).toBe("—");
  });

  it("los centavos de un texto decimal se leen exactos; lo que no tiene esa forma no se adivina", () => {
    expect(enCentavos("1234.5")).toBe(123450n);
    expect(enCentavos("-20.05")).toBe(-2005n);
    expect(enCentavos("0")).toBe(0n);
    for (const mal of ["", "1,5", "1.234", "abc", "1e3", " 1"]) expect(enCentavos(mal)).toBeNull();
  });
});

describe("la hora de Argentina", () => {
  it("se lee sin pasar por Date: el día de un registro de las 23:30 es el suyo", () => {
    expect(fechaYHoraDeArgentina("2026-12-03T23:30:00-03:00")).toBe("03/12/2026 23:30");
    expect(fechaYHoraDeArgentina("2026-12-03T09:15:07.123-03:00")).toBe("03/12/2026 09:15");
  });

  it("lo que no tiene esa forma (UTC, otro huso, texto) no se muestra", () => {
    for (const mal of ["2026-12-04T02:30:00Z", "2026-12-04T02:30:00-02:00", "ayer", ""]) {
      expect(fechaYHoraDeArgentina(mal)).toBeNull();
    }
  });
});

describe("las facturas a pagar", () => {
  const factura = (extra: Partial<FacturaAPagarDeLaCuenta> = {}): FacturaAPagarDeLaCuenta => ({
    comprobanteId: "f1",
    tipo: "FACTURA_A",
    puntoDeVenta: 3,
    numero: 4581,
    venceEl: "2026-11-28",
    total: "30000.00",
    pendiente: "20000.00",
    vencida: true,
    ...extra,
  });

  it("nombre, vencimiento con formato, lo vencido marcado y los importes con formato", () => {
    const [fila] = armarLasFacturasAPagar([factura()]);
    expect(fila).toMatchObject({
      comprobanteId: "f1",
      vence: "28/11/2026",
      vencida: true,
      total: "$ 30.000,00",
      pendiente: "$ 20.000,00",
    });
    expect(fila?.nombre).toContain("0003-00004581");
  });

  it("sin vencimiento no hay fecha; lo que no tiene tipo o número se nombra con una raya", () => {
    const [sinVence, sinNumero] = armarLasFacturasAPagar([
      factura({ venceEl: null, vencida: false }),
      factura({ numero: null }),
    ]);
    expect(sinVence).toMatchObject({ vence: null, vencida: false });
    expect(sinNumero?.nombre).toBe("—");
  });
});

describe("el estado de cuenta", () => {
  const base: MovimientoDeLaCuenta = {
    asientoId: "m1",
    clase: "CARGO_DE_FACTURA_DE_COMPRA",
    naturaleza: "ORIGINAL",
    importe: "30000.00",
    saldoAcumulado: "30000.00",
    fechaNegocio: "2026-11-10",
    registradoEnArgentina: "2026-12-03T09:15:00-03:00",
    registradoPorCorreo: "marta@hotel.test",
    detalle: null,
    anulado: false,
    anula: null,
    anulable: false,
    reintegroAnulable: false,
    origenTipo: "compras.factura",
    origenId: "f1",
  };
  const factura: FacturaAPagarDeLaCuenta = {
    comprobanteId: "f1",
    tipo: "FACTURA_A",
    puntoDeVenta: 3,
    numero: 4581,
    venceEl: null,
    total: "30000.00",
    pendiente: "30000.00",
    vencida: false,
  };

  it("una factura de noviembre cargada en diciembre muestra las DOS fechas, y quién la cargó", () => {
    const [m] = armarLosMovimientos([base], [factura], t);
    expect(m).toMatchObject({
      fecha: "10/11/2026",
      quien: "marta@hotel.test",
      registrado: `${t.registrado} 03/12/2026 09:15`,
      importe: "$ 30.000,00",
      saldo: "$ 30.000,00",
    });
    expect(m?.descripcion).toContain("0003-00004581");
  });

  it("una factura que ya no está pendiente se nombra con la clase; el correo que no se pudo leer no se inventa", () => {
    const [m] = armarLosMovimientos([{ ...base, registradoPorCorreo: null }], [], t);
    expect(m).toMatchObject({ descripcion: t.factura, quien: null });
  });

  it("cada clase del libro usa un texto ya aprobado; las que no tienen, una raya", () => {
    const de = (clase: string, importe = "-10.00") =>
      armarLosMovimientos([{ ...base, clase, importe, origenTipo: "otro" }], [], t)[0]?.descripcion;
    expect(de("NOTA_DE_CREDITO_DE_COMPRA")).toBe(t.notaDeCredito);
    expect(de("NOTA_DE_DEBITO_DE_COMPRA", "10.00")).toBe(t.notaDeDebito);
    expect(de("PAGO_A_PROVEEDOR")).toBe(t.pagos);
    expect(de("CREDITO_A_FAVOR")).toBe(t.saldoAFavor);
    expect(de("RETENCION_PRACTICADA")).toBe(t.retenciones);
    expect(de("REINTEGRO_DE_PROVEEDOR", "10.00")).toBe("Reintegro del proveedor");
    expect(de("CLASE_QUE_NO_EXISTE")).toBe("—");
  });

  it("un ajuste dice «Debemos más» o «Debemos menos» según su signo, con su motivo", () => {
    const ajuste = (importe: string): MovimientoDeLaCuenta => ({
      ...base,
      clase: "AJUSTE_DE_SALDO",
      importe,
      detalle: "Cuenta vieja",
      anulable: true,
      origenTipo: "compras.ajuste_de_saldo",
    });
    const [mas, menos] = armarLosMovimientos([ajuste("75.00"), ajuste("-75.00")], [], t);
    expect(mas).toMatchObject({
      descripcion: t.debemosMas,
      motivo: "Cuenta vieja",
      anulable: true,
    });
    expect(menos?.descripcion).toBe(t.debemosMenos);
  });

  it("«Anulado» va SOLO en el original; el registro que lo anula dice «Anulación», qué anula y cuándo, y no lleva la marca ni el botón", () => {
    const original: MovimientoDeLaCuenta = {
      ...base,
      asientoId: "aj",
      clase: "AJUSTE_DE_SALDO",
      importe: "75.00",
      detalle: "Cuenta vieja",
      anulado: true,
      anulable: false,
      origenTipo: "compras.ajuste_de_saldo",
    };
    const espejo: MovimientoDeLaCuenta = {
      ...original,
      asientoId: "es",
      naturaleza: "ANULACION",
      importe: "-75.00",
      detalle: "Se cargó mal",
      anulado: false,
      registradoEnArgentina: "2026-12-04T10:00:00-03:00",
      anula: {
        clase: "AJUSTE_DE_SALDO",
        importe: "75.00",
        registradoEnArgentina: "2026-12-03T09:15:00-03:00",
      },
    };
    const [o, e] = armarLosMovimientos([original, espejo], [], t);
    expect(o).toMatchObject({ anulado: true, anulable: false, descripcion: t.debemosMas });
    expect(e).toMatchObject({
      anulado: false,
      anulable: false,
      motivo: "Se cargó mal",
      descripcion: `${t.anulacion} · ${t.debemosMas} · 03/12/2026 09:15`,
    });
  });

  it("un movimiento marcado como anulable solo se ofrece si es un original vigente (ni anulado ni espejo)", () => {
    const m = (extra: Partial<MovimientoDeLaCuenta>) =>
      armarLosMovimientos([{ ...base, anulable: true, ...extra }], [], t)[0]?.anulable;
    expect(m({})).toBe(true);
    expect(m({ anulado: true })).toBe(false);
    expect(m({ naturaleza: "ANULACION" })).toBe(false);
  });

  it("un reintegro vigente ofrece «Anular» con el id del reintegro; anulado, el espejo o un movimiento que no es reintegro, no", () => {
    const m = (extra: Partial<MovimientoDeLaCuenta>) =>
      armarLosMovimientos(
        [
          {
            ...base,
            clase: "REINTEGRO_DE_PROVEEDOR",
            importe: "300.00",
            origenTipo: "compras.reintegro",
            origenId: "r1",
            reintegroAnulable: true,
            ...extra,
          },
        ],
        [],
        t,
      )[0];
    expect(m({})?.reintegroId).toBe("r1");
    // Es un reintegro, no un ajuste: no ofrece la anulación del ajuste.
    expect(m({})?.anulable).toBe(false);
    expect(m({ anulado: true })?.reintegroId).toBeNull();
    expect(m({ naturaleza: "ANULACION" })?.reintegroId).toBeNull();
    expect(m({ reintegroAnulable: false })?.reintegroId).toBeNull();
    // La fila lleva el texto que aprobó el dueño.
    expect(m({})?.descripcion).toBe("Reintegro del proveedor");
  });
});

describe("el desglose por sucursal", () => {
  const nombres = new Map([
    ["n", "Norte"],
    ["s", "Sur"],
  ]);

  it("nombra cada sucursal, «Sin sucursal» para null y una raya para la que ya no se puede nombrar", () => {
    const d = armarElDesglose(
      [
        { sucursalId: "n", saldo: "600.00" },
        { sucursalId: "x", saldo: "10.00" },
        { sucursalId: null, saldo: "390.00" },
      ],
      nombres,
      t,
    );
    expect(d.filas.map((f) => f.nombre)).toEqual(["Norte", "—", t.sinSucursal]);
  });

  it("el total es la suma exacta de las filas, también con una sucursal a favor (negativa)", () => {
    const d = armarElDesglose(
      [
        { sucursalId: "n", saldo: "1000.10" },
        { sucursalId: "s", saldo: "-250.05" },
        { sucursalId: null, saldo: "0.07" },
      ],
      nombres,
      t,
    );
    expect(d.total).toBe("$ 750,12");
    expect(d.filas.map((f) => f.saldo)).toEqual(["$ 1.000,10", "-$ 250,05", "$ 0,07"]);
  });

  it("una cuenta sin sucursales suma cero", () => {
    expect(armarElDesglose([], nombres, t)).toEqual({ filas: [], total: "$ 0,00" });
  });
});
