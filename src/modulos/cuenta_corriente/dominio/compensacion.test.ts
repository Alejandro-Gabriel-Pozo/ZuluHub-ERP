import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { FORMA_DE_CLAVE } from "../../../primitivas/libro/clave";
import {
  CLASE_DE_LA_COMPENSACION,
  DETALLE_DE_LA_ANULACION_DE_LA_COMPENSACION,
  LINEAS_MAXIMAS_POR_LADO,
  ORDEN_DEL_LADO_A_COBRAR,
  ORDEN_DEL_LADO_A_PAGAR,
  ORIGEN_DE_LA_COMPENSACION,
  claveDeLaAnulacionDeLaCompensacion,
  claveDeLaImputacionDeLaCompensacion,
  claveDelAsientoDeLaCompensacion,
  huellaDeLaCompensacion,
  ordenDelLado,
  validarLaCompensacion,
  type LineaDeCompensacion,
  type PedidoDeCompensacion,
} from "./compensacion";

const ars = (t: string) => importeDesdeTexto(ARS, t);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const linea = (n: number, importe: string): LineaDeCompensacion => ({
  cargoId: id(n),
  importe: ars(importe),
});
const pedido = (
  importe: string,
  aCobrar: LineaDeCompensacion[],
  aPagar: LineaDeCompensacion[],
): PedidoDeCompensacion => ({ importe: ars(importe), aCobrar, aPagar });
const valida = (p: PedidoDeCompensacion) => {
  const r = validarLaCompensacion(p);
  return r.ok ? "OK" : r.error;
};

describe("lo que el libro y la base esperan de la compensación", () => {
  it("el origen, la clase y los órdenes son los de la base, letra por letra", () => {
    expect(ORIGEN_DE_LA_COMPENSACION).toBe("cuenta_corriente.compensacion");
    expect(ORIGEN_DE_LA_COMPENSACION).toMatch(/^[a-z_]+\.[a-z_]+$/);
    expect(CLASE_DE_LA_COMPENSACION).toBe("COMPENSACION");
    expect(ORDEN_DEL_LADO_A_COBRAR).toBe(1);
    expect(ORDEN_DEL_LADO_A_PAGAR).toBe(2);
    expect(ordenDelLado("A_COBRAR")).toBe(1);
    expect(ordenDelLado("A_PAGAR")).toBe(2);
    expect(DETALLE_DE_LA_ANULACION_DE_LA_COMPENSACION).toBe("ANULACION-DE-COMPENSACION");
  });
});

describe("claves de la compensación", () => {
  const uno = "11111111-1111-4111-8111-111111111111";
  const otro = "22222222-2222-4222-8222-222222222222";
  const generadoras = [
    claveDelAsientoDeLaCompensacion,
    claveDeLaImputacionDeLaCompensacion,
    claveDeLaAnulacionDeLaCompensacion,
  ];
  it("son deterministas, tienen la forma de clave del libro y cambian con el pedido y con el lado", () => {
    for (const clave of generadoras) {
      expect(clave(uno, "A_COBRAR")).toBe(clave(uno, "A_COBRAR"));
      expect(clave(uno, "A_COBRAR")).toMatch(FORMA_DE_CLAVE);
      expect(clave(uno, "A_COBRAR")).not.toBe(clave(otro, "A_COBRAR"));
      expect(clave(uno, "A_COBRAR")).not.toBe(clave(uno, "A_PAGAR"));
    }
  });
  it("las de asiento, imputación y anulación del mismo pedido y lado son distintas entre sí", () => {
    const claves = generadoras.map((g) => g(uno, "A_COBRAR"));
    expect(new Set(claves).size).toBe(3);
  });
});

describe("validarLaCompensacion", () => {
  it("dos lados que suman justo el importe, uno o varios renglones, son válidos", () => {
    expect(valida(pedido("100.00", [linea(1, "100.00")], [linea(2, "100.00")]))).toBe("OK");
    expect(
      valida(
        pedido(
          "100.00",
          [linea(1, "60.00"), linea(2, "40.00")],
          [linea(3, "30.50"), linea(4, "69.50")],
        ),
      ),
    ).toBe("OK");
  });
  it("un importe cero, negativo o en otra moneda se rechaza", () => {
    expect(valida(pedido("0.00", [linea(1, "1.00")], [linea(2, "1.00")]))).toBe("IMPORTE_INVALIDO");
    expect(valida(pedido("-5.00", [linea(1, "1.00")], [linea(2, "1.00")]))).toBe(
      "IMPORTE_INVALIDO",
    );
    const enOtraMoneda = {
      ...pedido("100.00", [linea(1, "100.00")], [linea(2, "100.00")]),
      importe: { ...ars("100.00"), moneda: "USD" },
    } as unknown as PedidoDeCompensacion;
    expect(valida(enOtraMoneda)).toBe("IMPORTE_INVALIDO");
  });
  it("un lado vacío, con demasiados renglones, con una factura repetida o con un importe no positivo se rechaza", () => {
    expect(valida(pedido("100.00", [], [linea(2, "100.00")]))).toBe("LINEAS_INVALIDAS");
    expect(valida(pedido("100.00", [linea(1, "100.00")], []))).toBe("LINEAS_INVALIDAS");
    expect(
      valida(pedido("100.00", [linea(1, "50.00"), linea(1, "50.00")], [linea(2, "100.00")])),
    ).toBe("LINEAS_INVALIDAS");
    expect(
      valida(pedido("100.00", [linea(1, "100.00"), linea(3, "0.00")], [linea(2, "100.00")])),
    ).toBe("LINEAS_INVALIDAS");
    expect(
      valida(pedido("100.00", [linea(1, "150.00"), linea(3, "-50.00")], [linea(2, "100.00")])),
    ).toBe("LINEAS_INVALIDAS");
  });
  it("un renglón en otra moneda se rechaza aunque su importe sea positivo", () => {
    const enDolares = {
      cargoId: id(5),
      importe: { ...ars("100.00"), moneda: "USD" },
    } as unknown as LineaDeCompensacion;
    expect(valida(pedido("100.00", [enDolares], [linea(2, "100.00")]))).toBe("LINEAS_INVALIDAS");
    expect(valida(pedido("100.00", [linea(1, "100.00")], [enDolares]))).toBe("LINEAS_INVALIDAS");
  });
  it("hasta el máximo de renglones por lado entra y uno más no", () => {
    const muchas = (n: number) => Array.from({ length: n }, (_, i) => linea(i + 1, "1.00"));
    const total = `${LINEAS_MAXIMAS_POR_LADO}.00`;
    expect(
      valida(pedido(total, muchas(LINEAS_MAXIMAS_POR_LADO), muchas(LINEAS_MAXIMAS_POR_LADO))),
    ).toBe("OK");
    const pasado = `${LINEAS_MAXIMAS_POR_LADO + 1}.00`;
    expect(
      valida(pedido(pasado, muchas(LINEAS_MAXIMAS_POR_LADO + 1), muchas(LINEAS_MAXIMAS_POR_LADO))),
    ).toBe("LINEAS_INVALIDAS");
  });
  it("los dos lados tienen que sumar EXACTAMENTE el importe (ni un centavo de más ni de menos, de ningún lado)", () => {
    expect(valida(pedido("100.00", [linea(1, "100.01")], [linea(2, "100.00")]))).toBe(
      "LADOS_DESIGUALES",
    );
    expect(valida(pedido("100.00", [linea(1, "100.00")], [linea(2, "99.99")]))).toBe(
      "LADOS_DESIGUALES",
    );
    expect(valida(pedido("100.00", [linea(1, "99.99")], [linea(2, "99.99")]))).toBe(
      "LADOS_DESIGUALES",
    );
  });
});

describe("huellaDeLaCompensacion", () => {
  const base = pedido("100.00", [linea(1, "60.00"), linea(2, "40.00")], [linea(3, "100.00")]);
  const parte = id(90);
  it("es estable, con la forma de sha256 y no depende del orden de las líneas", () => {
    const h = huellaDeLaCompensacion(parte, "ACTA 1", base);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeLaCompensacion(parte, "ACTA 1", base)).toBe(h);
    const invertido = pedido(
      "100.00",
      [linea(2, "40.00"), linea(1, "60.00")],
      [linea(3, "100.00")],
    );
    expect(huellaDeLaCompensacion(parte, "ACTA 1", invertido)).toBe(h);
  });
  it("vector dorado: el sha256 de este pedido, calculado aparte a mano, es siempre el mismo", () => {
    // Sale de `sha256` de `["cuenta_corriente.compensacion",["…90","ACTA 1","100.00"],[renglones ordenados]]`: cambiar el formato haría que un reintento de algo ya guardado diera CLAVE_REUTILIZADA.
    expect(huellaDeLaCompensacion(parte, "ACTA 1", base)).toBe(
      "a09263530312a6c8188652a66334a7bc52445fde05c24d382abd2d1db6836994",
    );
  });
  it("cambia con la parte, la referencia, el importe, un cargo, un importe de línea y el lado", () => {
    const h = huellaDeLaCompensacion(parte, "ACTA 1", base);
    const otras = [
      huellaDeLaCompensacion(id(91), "ACTA 1", base),
      huellaDeLaCompensacion(parte, "ACTA 2", base),
      huellaDeLaCompensacion(parte, null, base),
      huellaDeLaCompensacion(
        parte,
        "ACTA 1",
        pedido("101.00", [linea(1, "61.00"), linea(2, "40.00")], [linea(3, "101.00")]),
      ),
      huellaDeLaCompensacion(
        parte,
        "ACTA 1",
        pedido("100.00", [linea(1, "60.00"), linea(9, "40.00")], [linea(3, "100.00")]),
      ),
      huellaDeLaCompensacion(
        parte,
        "ACTA 1",
        pedido("100.00", [linea(1, "50.00"), linea(2, "50.00")], [linea(3, "100.00")]),
      ),
      huellaDeLaCompensacion(
        parte,
        "ACTA 1",
        pedido("100.00", [linea(3, "100.00")], [linea(1, "60.00"), linea(2, "40.00")]),
      ),
    ];
    for (const otra of otras) expect(otra).not.toBe(h);
    expect(new Set(otras).size).toBe(otras.length);
  });
});
