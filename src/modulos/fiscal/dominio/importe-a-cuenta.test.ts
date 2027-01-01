import { describe, expect, it } from "vitest";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { importeACuentaAGuardar, ORIGENES_QUE_SE_CARGAN } from "./importe-a-cuenta";

const pesos = (monto: string) => importeDesdeTexto(ARS, monto);
const TOTAL = pesos("1000.00");
const INVALIDO = { ok: false, error: "IMPORTE_A_CUENTA_INVALIDO" };

type Caso = Readonly<{
  clase?: string;
  origen?: string;
  condicion?: readonly string[];
  receptor?: string | null;
  importe?: Importe;
}>;

const guardar = (caso: Caso = {}) => {
  const receptor = caso.receptor === undefined ? "parte-1" : caso.receptor;
  return importeACuentaAGuardar(
    {
      clase: caso.clase ?? "FACTURA",
      entrada: {
        clave: "clave",
        ...(receptor === null ? {} : { receptorParteId: receptor }),
        ...(caso.importe === undefined ? {} : { importeACuenta: caso.importe }),
      },
    },
    caso.origen ?? "MANUAL",
    { condicionDeVenta: caso.condicion ?? ["CUENTA_CORRIENTE"], total: TOTAL },
  );
};

describe("cuánto de una factura va a la cuenta", () => {
  it("los orígenes que se cargan son estos dos", () => {
    expect(ORIGENES_QUE_SE_CARGAN).toStrictEqual(["MANUAL", "RESERVA"]);
  });

  it("sin declararlo va el total (se guarda nulo), aun en algo que no se carga", () => {
    expect(guardar()).toStrictEqual({ ok: true, valor: null });
    expect(
      guardar({ clase: "NOTA_DE_CREDITO", origen: "TICKET", condicion: [], receptor: null }),
    ).toStrictEqual({ ok: true, valor: null });
  });

  it("declarado menor que el total se guarda tal cual; un centavo es el mínimo", () => {
    for (const monto of ["0.01", "400.00", "999.99"]) {
      expect(guardar({ importe: pesos(monto) }), monto).toStrictEqual({
        ok: true,
        valor: pesos(monto),
      });
    }
    expect(guardar({ importe: pesos("400.00"), origen: "RESERVA" })).toStrictEqual({
      ok: true,
      valor: pesos("400.00"),
    });
  });

  it("declarar exactamente el total es «el total»: nulo", () => {
    expect(guardar({ importe: pesos("1000.00") })).toStrictEqual({ ok: true, valor: null });
  });

  it("cero, negativo, un centavo más que el total u otra moneda se rechazan", () => {
    expect(guardar({ importe: pesos("0.00") })).toStrictEqual(INVALIDO);
    expect(guardar({ importe: pesos("-0.01") })).toStrictEqual(INVALIDO);
    expect(guardar({ importe: pesos("1000.01") })).toStrictEqual(INVALIDO);
    expect(
      guardar({ importe: { ...pesos("400.00"), moneda: "USD" } as unknown as Importe }),
    ).toStrictEqual(INVALIDO);
  });

  it("solo en una factura con cliente, de un origen que se carga y con cuenta corriente", () => {
    const importe = pesos("400.00");
    expect(guardar({ importe, clase: "NOTA_DE_CREDITO" })).toStrictEqual(INVALIDO);
    expect(guardar({ importe, receptor: null })).toStrictEqual(INVALIDO);
    expect(guardar({ importe, origen: "TICKET" })).toStrictEqual(INVALIDO);
    expect(guardar({ importe, condicion: [] })).toStrictEqual(INVALIDO);
    expect(guardar({ importe, condicion: ["CONTADO"] })).toStrictEqual(INVALIDO);
    expect(guardar({ importe, condicion: ["CONTADO", "CUENTA_CORRIENTE"] })).toStrictEqual({
      ok: true,
      valor: importe,
    });
  });
});
