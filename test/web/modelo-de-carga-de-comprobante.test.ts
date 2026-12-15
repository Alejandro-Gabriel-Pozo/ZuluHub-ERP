import { describe, expect, it } from "vitest";
import {
  letrasDelPunto,
  numeroSugerido,
  renglonNuevo,
  sePuedeAgregarUnRenglon,
  sePuedeGuardarLaCarga,
  letraDelTipo,
  tipoDeLaCarga,
  totalesDeLaCarga,
  type DatosDeLaCarga,
  type RenglonDeLaCarga,
} from "../../apps/web/ui/plantillas/ventas-cargadas/modelo-de-carga-de-comprobante";
import { calcularDesglose } from "../../src/primitivas/comprobante-fiscal/desglose";

/**
 * El modelo de la pantalla «Cargar comprobante» (CVC-3c-2): qué letras y qué número se ofrecen, y los totales de la vista, que salen de la MISMA función exacta que usa el servidor (centavos enteros, IVA por alícuota,
 * la mitad sube; nunca `number`). Previene: ofrecer una letra no permitida, sugerir el número de otro punto o tipo y mostrar un total que el servidor va a rechazar.
 */
const CONCEPTO = "11111111-1111-4111-8111-111111111111";
const DATOS: DatosDeLaCarga = {
  sucursal: { id: "s", nombre: "Centro" },
  fecha: "2026-12-10",
  puntos: [
    {
      id: "p1",
      numero: 7,
      letrasPermitidas: ["A", "B"],
      siguientes: [
        { tipo: "FACTURA_A", numero: 434 },
        { tipo: "FACTURA_B", numero: null },
      ],
    },
    { id: "p2", numero: 8, letrasPermitidas: [], siguientes: [] },
  ],
  conceptos: [{ id: CONCEPTO, nombre: "Alojamiento", alicuotaPorDefecto: "10.5" }],
  medios: [],
};
const renglon = (importe: string, alicuota = "21", clave = 0): RenglonDeLaCarga => ({
  clave,
  conceptoId: CONCEPTO,
  alicuota,
  importe,
});

describe("las letras y el número que se ofrecen", () => {
  it("solo las letras permitidas del punto; un punto sin letras (no verificable) o desconocido no ofrece ninguna", () => {
    expect(letrasDelPunto(DATOS, "p1")).toEqual(["A", "B"]);
    expect(letrasDelPunto(DATOS, "p2")).toEqual([]);
    expect(letrasDelPunto(DATOS, "otro")).toEqual([]);
  });

  it("el número sugerido es el de ese punto y tipo; sin nada que sugerir es `null`", () => {
    expect(numeroSugerido(DATOS, "p1", "A")).toBe(434);
    expect(numeroSugerido(DATOS, "p1", "B")).toBeNull();
    expect(numeroSugerido(DATOS, "p1", "C")).toBeNull();
    expect(numeroSugerido(DATOS, "otro", "A")).toBeNull();
    expect(tipoDeLaCarga("FACTURA", "B")).toBe("FACTURA_B");
    expect(tipoDeLaCarga("NOTA_CREDITO", "A")).toBe("NOTA_CREDITO_A");
    expect(tipoDeLaCarga("NOTA_DEBITO", "C")).toBe("NOTA_DEBITO_C");
  });

  it("un renglón nuevo arranca con el primer concepto y su alícuota por defecto; sin conceptos, vacío", () => {
    expect(renglonNuevo(DATOS, 3)).toEqual({
      clave: 3,
      conceptoId: CONCEPTO,
      alicuota: "10.5",
      importe: "",
    });
    expect(renglonNuevo({ ...DATOS, conceptos: [] }, 0)).toMatchObject({
      conceptoId: "",
      alicuota: "21",
    });
  });

  it("se pueden agregar renglones hasta el tope del servidor", () => {
    const cien = Array.from({ length: 100 }, (_, i) => renglon("1.00", "21", i));
    expect(sePuedeAgregarUnRenglon(cien.slice(0, 99))).toBe(true);
    expect(sePuedeAgregarUnRenglon(cien)).toBe(false);
  });
});

describe("las notas", () => {
  it("la letra de una nota es la de su factura", () => {
    expect(letraDelTipo("FACTURA_A")).toBe("A");
    expect(letraDelTipo("FACTURA_B")).toBe("B");
    expect(letraDelTipo("FACTURA_C")).toBe("C");
    expect(letraDelTipo("TIQUE")).toBe("");
    expect(letraDelTipo("FACTURA_T")).toBe("");
  });

  it("el número sugerido de una nota es el de SU tipo, no el de la factura", () => {
    const datos: DatosDeLaCarga = {
      ...DATOS,
      puntos: [
        {
          id: "p1",
          numero: 7,
          letrasPermitidas: ["A"],
          siguientes: [
            { tipo: "FACTURA_A", numero: 434 },
            { tipo: "NOTA_CREDITO_A", numero: 12 },
          ],
        },
      ],
    };
    expect(numeroSugerido(datos, "p1", "A", "NOTA_CREDITO")).toBe(12);
    expect(numeroSugerido(datos, "p1", "A", "NOTA_DEBITO")).toBeNull();
    expect(numeroSugerido(datos, "p1", "A")).toBe(434);
  });

  it("los totales de una nota se calculan como los de la factura de esa letra", () => {
    expect(totalesDeLaCarga("A", [renglon("100.00")], "NOTA_CREDITO")).toMatchObject({
      iva: "21.00",
      total: "121.00",
    });
    expect(totalesDeLaCarga("B", [renglon("121.00")], "NOTA_DEBITO")).toMatchObject({
      neto: "100.00",
      iva: "21.00",
    });
  });
});

describe("los totales de la vista", () => {
  it("letra A: el importe es el neto y el IVA se suma por alícuota", () => {
    expect(totalesDeLaCarga("A", [renglon("100000.00")])).toEqual({
      neto: "100000.00",
      noGravado: "0.00",
      exento: "0.00",
      iva: "21000.00",
      total: "121000.00",
    });
  });

  it("letra B: el importe es el total con IVA y el sistema separa neto e IVA; neto + IVA = total", () => {
    expect(totalesDeLaCarga("B", [renglon("121.00")])).toMatchObject({
      neto: "100.00",
      iva: "21.00",
      total: "121.00",
    });
    expect(totalesDeLaCarga("B", [renglon("100.00", "10.5")])).toMatchObject({
      neto: "90.50",
      iva: "9.50",
      total: "100.00",
    });
  });

  it("letra C: sin IVA; exento y no gravado no llevan IVA", () => {
    expect(totalesDeLaCarga("C", [renglon("50.00")])).toMatchObject({
      iva: "0.00",
      total: "50.00",
    });
    expect(
      totalesDeLaCarga("A", [renglon("100.00", "EXENTO"), renglon("10.00", "NO_GRAVADO", 1)]),
    ).toMatchObject({ iva: "0.00", exento: "100.00", noGravado: "10.00", total: "110.00" });
  });

  it("la mitad sube y la suma por alícuota no pierde un centavo (A: 0,50 al 21 % da 0,11 de IVA)", () => {
    expect(totalesDeLaCarga("A", [renglon("0.50")])).toMatchObject({ iva: "0.11", total: "0.61" });
    expect(totalesDeLaCarga("A", [renglon("0.50"), renglon("0.50", "21", 1)])).toMatchObject({
      iva: "0.21",
      total: "1.21",
    });
  });

  it("es la MISMA cuenta que hace el servidor al guardar (la función del desglose)", () => {
    const renglones = [renglon("1234.56"), renglon("99.99", "10.5", 1), renglon("7.00", "27", 2)];
    for (const letra of ["A", "B", "C"] as const) {
      const servidor = calcularDesglose(
        tipoDeLaCarga("FACTURA", letra),
        renglones.map((r) => ({
          conceptoId: r.conceptoId,
          alicuota: r.alicuota,
          importe: r.importe,
        })),
      );
      if (!servidor.ok) throw new Error("el desglose tenía que calcular");
      const vista = totalesDeLaCarga(letra, renglones);
      expect(vista?.total).toBe((Number(servidor.valor.totalEnCentavos) / 100).toFixed(2));
    }
  });

  it("sin concepto, sin importe, con un importe mal escrito o sin renglones no hay total (nunca uno a medias)", () => {
    expect(totalesDeLaCarga("A", [renglon("")])).toBeNull();
    expect(totalesDeLaCarga("A", [{ ...renglon("10.00"), conceptoId: "" }])).toBeNull();
    expect(totalesDeLaCarga("A", [renglon("1e3")])).toBeNull();
    expect(totalesDeLaCarga("A", [renglon("0.00")])).toBeNull();
    expect(totalesDeLaCarga("A", [renglon("10.00"), renglon("")])).toBeNull();
    expect(totalesDeLaCarga("A", [])).toBeNull();
  });
});

describe("cuándo se ofrece «Guardar»", () => {
  const completo = {
    puntoId: "p1",
    letra: "A",
    fecha: "2026-12-10",
    numero: "434",
    cobro: "PENDIENTE",
    documento: "20123456786",
    clase: "FACTURA" as const,
    factura: "",
    totales: totalesDeLaCarga("A", [renglon("10.00")]),
  };

  it("con todo lo mínimo, sí; si falta cualquiera, no", () => {
    expect(sePuedeGuardarLaCarga(completo)).toBe(true);
    expect(sePuedeGuardarLaCarga({ ...completo, puntoId: "" })).toBe(false);
    expect(sePuedeGuardarLaCarga({ ...completo, letra: "" })).toBe(false);
    expect(sePuedeGuardarLaCarga({ ...completo, fecha: "" })).toBe(false);
    expect(sePuedeGuardarLaCarga({ ...completo, cobro: "" })).toBe(false);
    expect(sePuedeGuardarLaCarga({ ...completo, totales: null })).toBe(false);
  });

  it("en la letra A hace falta el documento del receptor (el servidor exige el CUIT); en la B y la C es opcional", () => {
    expect(sePuedeGuardarLaCarga({ ...completo, documento: "  " })).toBe(false);
    expect(sePuedeGuardarLaCarga({ ...completo, letra: "B", documento: "" })).toBe(true);
    expect(sePuedeGuardarLaCarga({ ...completo, letra: "C", documento: "" })).toBe(true);
  });

  it("la nota de crédito necesita su factura; la de débito puede ir sin ella", () => {
    const credito = { ...completo, clase: "NOTA_CREDITO" as const };
    expect(sePuedeGuardarLaCarga(credito)).toBe(false);
    expect(sePuedeGuardarLaCarga({ ...credito, factura: "f1" })).toBe(true);
    const debito = { ...completo, clase: "NOTA_DEBITO" as const };
    expect(sePuedeGuardarLaCarga(debito)).toBe(true);
  });

  it("el número es un entero positivo escrito con dígitos (el rango lo decide el servidor)", () => {
    for (const malo of ["", "0", "-1", "12,5", "1e3", " 12", "012"]) {
      expect(sePuedeGuardarLaCarga({ ...completo, numero: malo })).toBe(false);
    }
    expect(sePuedeGuardarLaCarga({ ...completo, numero: "1" })).toBe(true);
  });
});
