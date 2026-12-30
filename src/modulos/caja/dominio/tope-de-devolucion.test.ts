import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  decidirContraElTope,
  quedaNotaDeCreditoPendiente,
  type DatosDelTope,
} from "./tope-de-devolucion";

const ars = (monto: string) => importeDesdeTexto(ARS, monto);

type Caso = Partial<Record<"devuelto" | "favor" | "notas" | "esta", string>> &
  Readonly<{ facturado?: boolean; sinNota?: boolean }>;

/** Un ticket cobrado de 1000. */
const decidir = (c: Caso) =>
  decidirContraElTope({
    cobrado: ars("1000.00"),
    devuelto: ars(c.devuelto ?? "0.00"),
    puestoAFavor: ars(c.favor ?? "0.00"),
    acreditadoFirme: ars(c.notas ?? "0.00"),
    estaDevolucion: ars(c.esta ?? "100.00"),
    facturado: c.facturado ?? true,
    sinNota: c.sinNota ?? false,
  } satisfies DatosDelTope);

const comun = { ok: true, valor: { excepcion: null } };
const excepcion = (conNota: string, sinNota: string) => ({
  ok: true,
  valor: { excepcion: { conNota: ars(conNota), sinNota: ars(sinNota) } },
});
const requiere = { ok: false, error: "DEVOLUCION_REQUIERE_NOTA_DE_CREDITO" };
const supera = (importe: string, devuelto = "0.00", afavor = "0.00") => ({
  ok: false,
  error: {
    error: "DEVOLUCION_SUPERA_EL_TOPE",
    parametros: { importe, cobrado: "1000.00", devuelto, afavor },
  },
});

describe("el tope de lo que se devuelve de un ticket", () => {
  it.each<readonly [string, Caso, unknown]>([
    ["sin factura, hasta lo cobrado", { facturado: false, esta: "1000.00" }, comun],
    ["sin factura, un centavo más no", { facturado: false, esta: "1000.01" }, supera("1000.00")],
    [
      "sin factura, las notas no habilitan nada de más",
      { facturado: false, notas: "9000.00" },
      comun,
    ],
    ["facturado sin nota y sin permiso", {}, requiere],
    [
      "facturado sin nota y con permiso",
      { sinNota: true, esta: "1000.00" },
      excepcion("0.00", "1000.00"),
    ],
    ["el permiso no deja pasar el tope", { sinNota: true, esta: "1000.01" }, supera("1000.00")],
    ["justo la nota pendiente", { notas: "500.00", esta: "500.00" }, comun],
    ["dentro de la nota, con permiso, no se marca", { notas: "500.00", sinNota: true }, comun],
    ["más que la nota pendiente", { notas: "500.00", esta: "500.01" }, supera("500.00")],
    [
      "más que la nota pendiente, con permiso: la nota cubre su parte y el resto va sin nota",
      { notas: "500.00", esta: "700.00", sinNota: true },
      excepcion("500.00", "200.00"),
    ],
    [
      "más que el tope con permiso y nota pendiente: dice el tope",
      { notas: "500.00", esta: "1200.00", sinNota: true },
      supera("1000.00"),
    ],
    [
      "más que el tope con nota pendiente: dice la pendiente",
      { notas: "500.00", esta: "1200.00" },
      supera("500.00"),
    ],
    [
      "lo puesto a favor baja el tope",
      { favor: "600.00", notas: "600.00", esta: "400.01", sinNota: true },
      supera("400.00", "0.00", "600.00"),
    ],
    [
      "lo devuelto sin nota gasta la nota posterior",
      { devuelto: "700.00", notas: "500.00" },
      requiere,
    ],
    [
      "notas mayores que el tope: la pendiente nunca lo supera",
      { devuelto: "600.00", notas: "5000.00", esta: "500.00" },
      supera("400.00", "600.00"),
    ],
    [
      "tope agotado",
      { devuelto: "400.00", favor: "600.00", notas: "600.00", esta: "0.01", sinNota: true },
      supera("0.00", "400.00", "600.00"),
    ],
    [
      "nunca negativo",
      { devuelto: "800.00", favor: "600.00", esta: "0.01" },
      supera("0.00", "800.00", "600.00"),
    ],
  ])("%s", (_, caso, esperado) => {
    expect(decidir(caso)).toEqual(esperado);
  });
});

describe("quedaNotaDeCreditoPendiente", () => {
  it.each([
    ["sin factura nunca falta", false, "500.00", "0.00", "0.00", false],
    ["sin devolución no falta", true, "0.00", "0.00", "0.00", false],
    ["devuelto sin nota", true, "500.00", "0.00", "0.00", true],
    ["la nota cubre justo", true, "500.00", "0.00", "500.00", false],
    ["un centavo sin cubrir", true, "500.01", "0.00", "500.00", true],
    ["la nota ya quedó a favor y además se devolvió", true, "100.00", "500.00", "500.00", true],
  ])("%s", (_caso, facturado, devuelto, aFavor, acreditado, falta) => {
    expect(
      quedaNotaDeCreditoPendiente({
        facturado,
        devuelto: ars(devuelto),
        puestoAFavor: ars(aFavor),
        acreditadoFirme: ars(acreditado),
      }),
    ).toBe(falta);
  });
});
