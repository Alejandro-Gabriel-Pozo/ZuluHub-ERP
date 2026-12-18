import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_FILAS_POR_LOTE,
  loteAdmitido,
  planearCodigos,
  type CodigoEnUso,
  type FilaDeCodigo,
  type ProductoDelLote,
} from "./codigos-masivos";

const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";
const P3 = "00000000-0000-4000-8000-000000000003";
const FUERA = "00000000-0000-4000-8000-0000000000ff";

const productos = (...p: ProductoDelLote[]) => new Map(p.map((x) => [x.id, x]));
const sin = (id: string): ProductoDelLote => ({ id, codigo: null });
const fila = (productoId: string, codigo: string): FilaDeCodigo => ({ productoId, codigo });

describe("loteAdmitido", () => {
  it("un lote de 1 a MAXIMO filas con productos distintos se admite", () => {
    expect(loteAdmitido([fila(P1, "A")])).toBe(true);
    const tope = Array.from({ length: MAXIMO_DE_FILAS_POR_LOTE }, (_, i) =>
      fila(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, `C${i}`),
    );
    expect(loteAdmitido(tope)).toBe(true);
  });
  it("vacío, sobre el tope o con el mismo producto dos veces NO es un lote", () => {
    expect(loteAdmitido([])).toBe(false);
    const demasiadas = Array.from({ length: MAXIMO_DE_FILAS_POR_LOTE + 1 }, (_, i) =>
      fila(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, `C${i}`),
    );
    expect(loteAdmitido(demasiadas)).toBe(false);
    expect(loteAdmitido([fila(P1, "A"), fila(P1, "B")])).toBe(false);
  });
});

describe("planearCodigos", () => {
  it("un producto sin código recibe el pedido: GUARDADO y por escribir", () => {
    const plan = planearCodigos([fila(P1, "PAN-1")], productos(sin(P1)), []);
    expect(plan).toEqual({ resultados: ["GUARDADO"], porEscribir: [fila(P1, "PAN-1")] });
  });

  it("con EXACTAMENTE el código pedido es GUARDADO sin escribir (repetir el lote no cambia nada); con OTRO es YA_TENIA y no se pisa", () => {
    const ps = productos({ id: P1, codigo: "PAN-1" }, { id: P2, codigo: "PAN-1" });
    const plan = planearCodigos([fila(P1, "PAN-1"), fila(P2, "PAN-9")], ps, [
      { productoId: P1, codigo: "PAN-1" },
      { productoId: P2, codigo: "PAN-1" },
    ]);
    expect(plan.resultados).toEqual(["GUARDADO", "YA_TENIA"]);
    expect(plan.porEscribir).toEqual([]);
  });

  it("«a1» no es «A1» para quien ya lo tiene: distinto código es YA_TENIA (no GUARDADO)", () => {
    const plan = planearCodigos([fila(P1, "A1")], productos({ id: P1, codigo: "a1" }), [
      { productoId: P1, codigo: "a1" },
    ]);
    expect(plan.resultados).toEqual(["YA_TENIA"]);
  });

  it("un código que ya usa OTRO producto de la empresa es REPETIDO, sin distinguir mayúsculas", () => {
    const enUso: CodigoEnUso[] = [{ productoId: P3, codigo: "Pan-1" }];
    for (const pedido of ["Pan-1", "pan-1", "PAN-1"]) {
      const plan = planearCodigos([fila(P1, pedido)], productos(sin(P1)), enUso);
      expect(plan, pedido).toEqual({ resultados: ["REPETIDO"], porEscribir: [] });
    }
  });

  it("dentro del lote, «A1» y «a1» (o dos iguales) se rechazan LAS DOS y ninguna se escribe; las demás filas siguen", () => {
    const plan = planearCodigos(
      [fila(P1, "A1"), fila(P2, "a1"), fila(P3, "B2")],
      productos(sin(P1), sin(P2), sin(P3)),
      [],
    );
    expect(plan.resultados).toEqual(["REPETIDO", "REPETIDO", "GUARDADO"]);
    expect(plan.porEscribir).toEqual([fila(P3, "B2")]);
    const iguales = planearCodigos([fila(P1, "X"), fila(P2, "X")], productos(sin(P1), sin(P2)), []);
    expect(iguales.resultados).toEqual(["REPETIDO", "REPETIDO"]);
    expect(iguales.porEscribir).toEqual([]);
  });

  it("un formato inválido es INVALIDO (vacío, espacios, signos, 41 caracteres), sin recortar ni corregir", () => {
    for (const malo of ["", " A1", "A1 ", "A 1", "A/1", "ñ", "A".repeat(41)]) {
      const plan = planearCodigos([fila(P1, malo)], productos(sin(P1)), []);
      expect(plan, JSON.stringify(malo)).toEqual({ resultados: ["INVALIDO"], porEscribir: [] });
    }
    expect(planearCodigos([fila(P1, "A".repeat(40))], productos(sin(P1)), []).resultados).toEqual([
      "GUARDADO",
    ]);
  });

  it("un producto que no está en el mapa (otra empresa, inexistente, inactivo o con un id que no es uuid) es NO_ENCONTRADO", () => {
    const plan = planearCodigos(
      [fila(FUERA, "A"), fila("no-es-uuid", "B")],
      productos(sin(P1)),
      [],
    );
    expect(plan).toEqual({ resultados: ["NO_ENCONTRADO", "NO_ENCONTRADO"], porEscribir: [] });
  });

  it("una fila inválida no cuenta como pedido repetido de la buena (el repetido solo se mira entre filas con formato válido)", () => {
    const plan = planearCodigos(
      [fila(P1, "A 1"), fila(P2, "a 1")],
      productos(sin(P1), sin(P2)),
      [],
    );
    expect(plan.resultados).toEqual(["INVALIDO", "INVALIDO"]);
  });

  it("el resultado sale en el orden en que llegaron las filas", () => {
    const plan = planearCodigos(
      [fila(P3, "C"), fila(FUERA, "X"), fila(P1, "A")],
      productos(sin(P1), sin(P3)),
      [],
    );
    expect(plan.resultados).toEqual(["GUARDADO", "NO_ENCONTRADO", "GUARDADO"]);
    expect(plan.porEscribir.map((f) => f.productoId)).toEqual([P3, P1]);
  });

  it("es determinista: el mismo lote da el mismo plan aunque se repita", () => {
    const filas = [fila(P1, "A"), fila(P2, "B")];
    const ps = productos(sin(P1), sin(P2));
    expect(planearCodigos(filas, ps, [])).toEqual(planearCodigos(filas, ps, []));
  });
});
