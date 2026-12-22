import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  decidirAnulacionDeTraspaso,
  decidirConteo,
  decidirSaldoInicial,
  decidirTraspaso,
  huellaDeAnulacionDeTraspaso,
  huellaDeConteo,
  huellaDeSaldoInicial,
  huellaDeTraspaso,
  saldoDeCajaFuerte,
  type SentidoDeTraspaso,
} from "./caja-fuerte";

const plata = (texto: string) => importeDesdeTexto(ARS, texto);
const pesos = (monto: string) => ({ moneda: "ARS", monto });
const error = (r: { ok: boolean; error?: unknown }) => (r.ok ? null : r.error);
function valor<T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error(`se esperaba ok: ${String(r.error)}`);
  return r.valor;
}

describe("saldoDeCajaFuerte", () => {
  it("suma con signo, exacto al centavo; sin movimientos es cero", () => {
    expect(importeATexto(saldoDeCajaFuerte([]))).toBe("0.00");
    const saldo = saldoDeCajaFuerte(["100.10", "0.20", "-50.05"].map(plata));
    expect(importeATexto(saldo)).toBe("50.25");
  });
});

describe("decidirSaldoInicial", () => {
  it("admite cero y positivos, no negativos", () => {
    expect(importeATexto(valor(decidirSaldoInicial(pesos("0.00"))))).toBe("0.00");
    expect(importeATexto(valor(decidirSaldoInicial(pesos("1500.50"))))).toBe("1500.50");
    expect(decidirSaldoInicial(pesos("-0.01")).ok).toBe(false);
    expect(decidirSaldoInicial({ moneda: "USD", monto: "1.00" }).ok).toBe(false);
  });
});

describe("decidirTraspaso", () => {
  const pedido = (sentido: SentidoDeTraspaso, monto: string, motivo = "Guardado") => ({
    sentido,
    importe: pesos(monto),
    motivo,
  });

  it("guardar entra a la fuerte en positivo y no mira el saldo", () => {
    const t = valor(decidirTraspaso(pedido("A_LA_FUERTE", "100.00"), plata("0.00")));
    expect(t.clase).toBe("DESDE_LA_CAJA");
    expect(importeATexto(t.importeDeLaFuerte)).toBe("100.00");
    expect(importeATexto(t.importe)).toBe("100.00");
    expect(t.motivo).toBe("Guardado");
  });

  it("sacar sale en negativo, admite vaciarla y no pasarla de cero", () => {
    const t = valor(decidirTraspaso(pedido("A_LA_CAJA", "100.00"), plata("100.00")));
    expect(t.clase).toBe("HACIA_LA_CAJA");
    expect(importeATexto(t.importeDeLaFuerte)).toBe("-100.00");
    expect(importeATexto(t.importe)).toBe("100.00");
    expect(error(decidirTraspaso(pedido("A_LA_CAJA", "100.01"), plata("100.00")))).toBe(
      "CAJA_FUERTE_SIN_SALDO_SUFICIENTE",
    );
  });

  it("rechaza importe no positivo, motivo vacío y un sentido desconocido", () => {
    expect(decidirTraspaso(pedido("A_LA_FUERTE", "0.00"), plata("0.00")).ok).toBe(false);
    expect(decidirTraspaso(pedido("A_LA_FUERTE", "-1.00"), plata("0.00")).ok).toBe(false);
    expect(error(decidirTraspaso(pedido("A_LA_FUERTE", "1.00", "   "), plata("0.00")))).toBe(
      "MOTIVO_INVALIDO",
    );
    expect(error(decidirTraspaso(pedido("OTRO" as SentidoDeTraspaso, "1.00"), plata("9.00")))).toBe(
      "SENTIDO_INVALIDO",
    );
  });
});

describe("decidirConteo", () => {
  const contar = (contado: string, visto: string, motivo: string | null, saldo = visto) =>
    decidirConteo({ contado: pesos(contado), saldoVisto: pesos(visto), motivo }, plata(saldo));

  it("si coincide no pide motivo: sin texto queda en null, con texto se guarda el de la persona", () => {
    for (const motivo of [null, "", "  "]) {
      const c = valor(contar("10.00", "10.00", motivo));
      expect(importeATexto(c.diferencia)).toBe("0.00");
      expect(importeATexto(c.contado)).toBe("10.00");
      expect(c.motivo).toBeNull();
    }
    expect(valor(contar("10.00", "10.00", " Control de la noche ")).motivo).toBe(
      "Control de la noche",
    );
  });

  it("con diferencia exige motivo y la calcula con su signo", () => {
    expect(error(contar("9.99", "10.00", null))).toBe("MOTIVO_INVALIDO");
    expect(error(contar("9.99", "10.00", " "))).toBe("MOTIVO_INVALIDO");
    const faltante = valor(contar("9.99", "10.00", "Falta un centavo"));
    expect(importeATexto(faltante.diferencia)).toBe("-0.01");
    expect(faltante.motivo).toBe("Falta un centavo");
    expect(importeATexto(valor(contar("12.00", "10.00", "Sobra")).diferencia)).toBe("2.00");
  });

  it("si el saldo cambió desde que se mostró, no ajusta", () => {
    expect(error(contar("10.00", "10.00", null, "11.00"))).toBe("CAJA_FUERTE_SALDO_CAMBIO");
  });

  it("rechaza importes negativos y un motivo que pasa el largo", () => {
    expect(contar("-1.00", "0.00", "x").ok).toBe(false);
    expect(contar("1.00", "-1.00", "x").ok).toBe(false);
    expect(error(contar("1.00", "0.00", "a".repeat(501)))).toBe("MOTIVO_INVALIDO");
  });
});

describe("decidirAnulacionDeTraspaso", () => {
  const original = (clase: "DESDE_LA_CAJA" | "HACIA_LA_CAJA", importe: string) => ({
    clase,
    importe: plata(importe),
    anulado: false,
  });

  it("devuelve el importe opuesto", () => {
    const a = valor(
      decidirAnulacionDeTraspaso(original("DESDE_LA_CAJA", "40.00"), "error", plata("40.00")),
    );
    expect(importeATexto(a.importe)).toBe("-40.00");
    expect(a.motivo).toBe("error");
    const b = valor(
      decidirAnulacionDeTraspaso(original("HACIA_LA_CAJA", "-40.00"), "error", plata("0.00")),
    );
    expect(importeATexto(b.importe)).toBe("40.00");
  });

  it("no deja la fuerte en negativo", () => {
    expect(
      error(
        decidirAnulacionDeTraspaso(original("DESDE_LA_CAJA", "40.00"), "error", plata("39.99")),
      ),
    ).toBe("CAJA_FUERTE_SIN_SALDO_SUFICIENTE");
  });

  it("solo anula traspasos, una vez y con motivo", () => {
    for (const clase of ["SALDO_INICIAL", "CONTEO", "ANULACION"] as const) {
      const r = decidirAnulacionDeTraspaso(
        { clase, importe: plata("1.00"), anulado: false },
        "error",
        plata("9.00"),
      );
      expect(error(r)).toBe("MOVIMIENTO_NO_ANULABLE");
    }
    const anulado = { ...original("DESDE_LA_CAJA", "1.00"), anulado: true };
    expect(error(decidirAnulacionDeTraspaso(anulado, "error", plata("9.00")))).toBe(
      "MOVIMIENTO_YA_ANULADO",
    );
    expect(
      error(decidirAnulacionDeTraspaso(original("DESDE_LA_CAJA", "1.00"), "  ", plata("9.00"))),
    ).toBe("MOTIVO_INVALIDO");
  });
});

describe("huellas", () => {
  const base = {
    cajaFuerteId: "f",
    cajaId: "c",
    sentido: "A_LA_FUERTE" as SentidoDeTraspaso,
    importe: plata("1.00"),
    motivo: "m",
  };

  it("cualquier campo distinto cambia la huella", () => {
    const variantes = [
      base,
      { ...base, cajaFuerteId: "g" },
      { ...base, cajaId: "d" },
      { ...base, sentido: "A_LA_CAJA" as SentidoDeTraspaso },
      { ...base, importe: plata("1.01") },
      { ...base, motivo: "n" },
    ].map(huellaDeTraspaso);
    expect(new Set(variantes).size).toBe(variantes.length);
    expect(huellaDeTraspaso(base)).toBe(huellaDeTraspaso({ ...base }));
  });

  it("saldo inicial, conteo y anulación distinguen cada campo y no se confunden entre sí", () => {
    const todas = [
      huellaDeSaldoInicial("f", plata("1.00"), "m"),
      huellaDeSaldoInicial("g", plata("1.00"), "m"),
      huellaDeSaldoInicial("f", plata("1.01"), "m"),
      huellaDeSaldoInicial("f", plata("1.00"), "n"),
      huellaDeConteo("f", plata("1.00"), plata("1.00"), null),
      huellaDeConteo("g", plata("1.00"), plata("1.00"), null),
      huellaDeConteo("f", plata("1.01"), plata("1.00"), null),
      huellaDeConteo("f", plata("1.00"), plata("1.01"), null),
      huellaDeConteo("f", plata("1.00"), plata("1.00"), "m"),
      huellaDeAnulacionDeTraspaso("f", "m"),
      huellaDeAnulacionDeTraspaso("g", "m"),
      huellaDeAnulacionDeTraspaso("f", "n"),
    ];
    expect(new Set(todas).size).toBe(todas.length);
  });
});

describe("la huella de cada operación lleva SU etiqueta", () => {
  // La huella de cada tipo, escrita entera: si la etiqueta cambia o se vacía, dos operaciones distintas con los mismos campos podrían tomarse por la misma (colisión de idempotencia).
  const sha = (campos: readonly (string | null)[]) =>
    createHash("sha256").update(JSON.stringify(campos)).digest("hex");

  it("saldo inicial, traspaso, conteo y anulación dan exactamente su huella", () => {
    expect(huellaDeSaldoInicial("f", plata("1.00"), "m")).toBe(
      sha(["caja.fuerte.saldo_inicial", "f", "1.00", "m"]),
    );
    expect(
      huellaDeTraspaso({
        cajaFuerteId: "f",
        cajaId: "c",
        sentido: "A_LA_FUERTE",
        importe: plata("1.00"),
        motivo: "m",
      }),
    ).toBe(sha(["caja.fuerte.traspaso", "f", "c", "A_LA_FUERTE", "1.00", "m"]));
    expect(huellaDeConteo("f", plata("1.00"), plata("2.00"), null)).toBe(
      sha(["caja.fuerte.conteo", "f", "1.00", "2.00", null]),
    );
    expect(huellaDeAnulacionDeTraspaso("v", "m")).toBe(sha(["caja.fuerte.anulacion", "v", "m"]));
  });
});
