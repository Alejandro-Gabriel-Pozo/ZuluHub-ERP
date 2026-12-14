import { describe, expect, it } from "vitest";
import { vigenteYProxima } from "./vigencia";

describe("vigente y próxima", () => {
  const filas = [
    { vigenteDesde: "2026-12-20", n: 3 },
    { vigenteDesde: "2026-12-01", n: 1 },
    { vigenteDesde: "2026-12-11", n: 2 },
    { vigenteDesde: "2027-01-05", n: 4 },
  ];

  it("la vigente es la última que empezó hasta hoy (incluido) y la próxima, la primera que empieza después", () => {
    expect(vigenteYProxima(filas, "2026-12-11")).toEqual({ vigente: filas[2], proxima: filas[0] });
    expect(vigenteYProxima(filas, "2026-12-10")).toEqual({ vigente: filas[1], proxima: filas[2] });
    expect(vigenteYProxima(filas, "2027-02-01")).toEqual({ vigente: filas[3], proxima: null });
    expect(vigenteYProxima(filas, "2026-11-30")).toEqual({ vigente: null, proxima: filas[1] });
    expect(vigenteYProxima([], "2026-11-30")).toEqual({ vigente: null, proxima: null });
  });

  it("no depende del orden de las filas: una vigente más vieja que llega después no pisa a la más nueva", () => {
    const nueva = { vigenteDesde: "2026-12-11", n: 2 };
    const vieja = { vigenteDesde: "2026-12-01", n: 1 };
    expect(vigenteYProxima([nueva, vieja], "2026-12-15")).toEqual({
      vigente: nueva,
      proxima: null,
    });
    expect(vigenteYProxima([vieja, nueva], "2026-12-15")).toEqual({
      vigente: nueva,
      proxima: null,
    });
  });
});
