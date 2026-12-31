import { describe, expect, it } from "vitest";
import { distinguirParecidas, type ParaDistinguir } from "./distinguir";

const juan = (o: Partial<ParaDistinguir> = {}): ParaDistinguir => ({
  seLee: "juan perez|NOMBRE",
  telefonoDigitos: null,
  documentoNumero: null,
  email: null,
  ...o,
});

/** Previene: dos renglones idénticos entre los que se elige al azar. */
describe("distinguir fichas parecidas", () => {
  it("si ya se leen distinto no se muestra nada más", () => {
    const r = distinguirParecidas([
      juan({ telefonoDigitos: "1155551111" }),
      juan({ seLee: "otra" }),
    ]);
    expect(r).toEqual([
      { pistas: [], indistinguible: false },
      { pistas: [], indistinguible: false },
    ]);
  });

  it("dos homónimos: el final del teléfono; si coincide, el del documento; si no, el email", () => {
    const porTelefono = distinguirParecidas([
      juan({ telefonoDigitos: "1155551111" }),
      juan({ telefonoDigitos: "1155552222" }),
    ]);
    expect(porTelefono.map((d) => d.pistas)).toEqual([
      [{ tipo: "TELEFONO", termina: "1111" }],
      [{ tipo: "TELEFONO", termina: "2222" }],
    ]);
    const porDocumento = distinguirParecidas([
      juan({ telefonoDigitos: "1155551111", documentoNumero: "30111222" }),
      juan({ telefonoDigitos: "2215551111" }),
    ]);
    expect(porDocumento.map((d) => d.pistas)).toEqual([
      [{ tipo: "DOCUMENTO", termina: "1222" }],
      [],
    ]);
    expect(porDocumento.map((d) => d.indistinguible)).toEqual([false, false]);
    const porEmail = distinguirParecidas([juan({ email: "a@x.com" }), juan({ email: "b@x.com" })]);
    expect(porEmail.map((d) => d.pistas)).toEqual([
      [{ tipo: "EMAIL", email: "a@x.com" }],
      [{ tipo: "EMAIL", email: "b@x.com" }],
    ]);
  });

  it("varios datos juntos cuando ninguno solo alcanza, y sin nada que las separe no se puede elegir", () => {
    const juntos = distinguirParecidas([
      juan({ telefonoDigitos: "1111", email: "a@x.com" }),
      juan({ telefonoDigitos: "1111", email: "b@x.com" }),
      juan({ telefonoDigitos: "2222", email: "a@x.com" }),
    ]);
    expect(juntos.map((d) => d.indistinguible)).toEqual([false, false, false]);
    expect(new Set(juntos.map((d) => JSON.stringify(d.pistas))).size).toBe(3);
    expect(distinguirParecidas([juan(), juan()]).map((d) => d.indistinguible)).toEqual([
      true,
      true,
    ]);
  });
});
