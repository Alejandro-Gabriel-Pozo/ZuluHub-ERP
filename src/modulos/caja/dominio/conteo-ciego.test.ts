import { describe, expect, it } from "vitest";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { ArqueoCalculado, LineaDeArqueo } from "./arqueo";
import {
  ACCION_DE_CONTEO_DECLARADO,
  INTERRUPTOR_DE_CONTEO_CIEGO,
  conteoComparable,
} from "./conteo-ciego";

const valor = (texto: string): Importe => importeDesdeTexto(ARS, texto);
const linea = (cambios: Partial<LineaDeArqueo>): LineaDeArqueo => ({
  medioDePagoId: "efectivo",
  cuentaDeCobroId: null,
  esperado: valor("0"),
  contado: null,
  contadoMonedas: null,
  conforme: false,
  conformePor: null,
  conformeEn: null,
  diferencia: null,
  ...cambios,
});
const arqueo = (cambios: Partial<ArqueoCalculado>): ArqueoCalculado => ({
  lineas: [],
  billetes: [],
  observacion: null,
  ...cambios,
});

describe("conteo ciego", () => {
  it("la clave del interruptor y la acción de la constancia son estas (ya hay datos con ellas)", () => {
    expect(INTERRUPTOR_DE_CONTEO_CIEGO).toBe("conteo_ciego");
    expect(ACCION_DE_CONTEO_DECLARADO).toBe("SESION_CAJA_CONTEO_DECLARADO");
  });

  it("lo contado: cada línea en su orden con su total, las monedas y solo los billetes con cantidad", () => {
    const comparable = conteoComparable(
      arqueo({
        lineas: [
          linea({ medioDePagoId: "debito", cuentaDeCobroId: "posnet", contado: valor("40.50") }),
          linea({ contado: valor("1035.25"), contadoMonedas: valor("35.25") }),
          linea({ medioDePagoId: "qr" }),
        ],
        billetes: [
          { denominacion: 1000, cantidad: 1 },
          { denominacion: 500, cantidad: 0 },
          { denominacion: 100, cantidad: 2 },
        ],
      }),
    );
    expect(comparable).toStrictEqual([
      [
        ["debito", "posnet", "40.50"],
        ["efectivo", null, "1035.25"],
        ["qr", null, null],
      ],
      "35.25",
      [
        [1000, 1],
        [100, 2],
      ],
    ]);
  });

  it("sin monedas contadas en ninguna línea, las monedas van vacías", () => {
    expect(conteoComparable(arqueo({ lineas: [linea({ contado: valor("5") })] }))).toStrictEqual([
      [["efectivo", null, "5.00"]],
      null,
      [],
    ]);
  });
});
