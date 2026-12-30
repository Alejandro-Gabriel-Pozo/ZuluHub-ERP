import { describe, expect, it } from "vitest";
import type { CajasParaCobrarParaLaPantalla } from "./cobrar-web";
import { decidirLaCaja, decidirLaCajaParaCobrar } from "./decidir-la-caja";

type Caja = CajasParaCobrarParaLaPantalla["cajas"][number];

const caja = (cajaId: string, estado: Caja["estado"], jornadaVencida = false): Caja => ({
  cajaId,
  nombre: cajaId,
  estado,
  sesionId: estado === "SIN_SESION" ? null : `sesion-${cajaId}`,
  fechaDeNegocio: estado === "SIN_SESION" ? null : "2026-11-16",
  jornadaVencida,
});
const estado = (
  cajas: readonly Caja[],
  jornada: CajasParaCobrarParaLaPantalla["jornadaActual"]["estado"] = "ABIERTA",
): CajasParaCobrarParaLaPantalla => ({
  cajas,
  jornadaActual: { fechaDeNegocio: "2026-11-16", estado: jornada },
});

describe("decidirLaCaja (DEC-0502: nace cerrado, nunca se asume una caja)", () => {
  it("una sola caja abierta de la jornada de hoy: se cobra en esa", () => {
    expect(decidirLaCaja(estado([caja("c1", "ABIERTA")]))).toEqual({ tipo: "LISTA", cajaId: "c1" });
  });

  it("la única abierta gana aunque otra caja esté sin sesión o en cierre", () => {
    expect(decidirLaCaja(estado([caja("c1", "SIN_SESION"), caja("c2", "ABIERTA")]))).toEqual({
      tipo: "LISTA",
      cajaId: "c2",
    });
    expect(decidirLaCaja(estado([caja("c1", "EN_CIERRE"), caja("c2", "ABIERTA")]))).toEqual({
      tipo: "LISTA",
      cajaId: "c2",
    });
  });

  it("todas sin sesión: hay que abrir la caja", () => {
    expect(decidirLaCaja(estado([caja("c1", "SIN_SESION")]))).toEqual({ tipo: "ABRIR_LA_CAJA" });
    expect(decidirLaCaja(estado([caja("c1", "SIN_SESION"), caja("c2", "SIN_SESION")]))).toEqual({
      tipo: "ABRIR_LA_CAJA",
    });
  });

  it("más de una abierta: no se elige por la persona", () => {
    expect(decidirLaCaja(estado([caja("c1", "ABIERTA"), caja("c2", "ABIERTA")]))).toEqual({
      tipo: "NO_PERMITIDO",
      jornadaCerrada: false,
    });
  });

  it("la caja en cierre, o en cierre junto a una sin sesión: no se permite", () => {
    expect(decidirLaCaja(estado([caja("c1", "EN_CIERRE")]))).toEqual({
      tipo: "NO_PERMITIDO",
      jornadaCerrada: false,
      cajaEnCierre: true,
    });
    expect(decidirLaCaja(estado([caja("c1", "EN_CIERRE"), caja("c2", "SIN_SESION")]))).toEqual({
      tipo: "NO_PERMITIDO",
      jornadaCerrada: false,
      cajaEnCierre: true,
    });
  });

  it("una sesión de una jornada vencida no cobra", () => {
    expect(decidirLaCaja(estado([caja("c1", "ABIERTA", true)]))).toEqual({
      tipo: "NO_PERMITIDO",
      jornadaCerrada: false,
    });
  });

  it("sin ninguna caja creada (con el día abierto) lo dice: no es el genérico (H6 de Usuario 0)", () => {
    expect(decidirLaCaja(estado([]))).toEqual({ tipo: "SIN_CAJA_CREADA" });
  });

  it("sin ninguna caja y con el día en auditoría o cerrado sigue el genérico: el día manda", () => {
    for (const jornada of ["EN_AUDITORIA", "CERRADA"] as const) {
      expect(decidirLaCaja(estado([], jornada))).toEqual({
        tipo: "NO_PERMITIDO",
        jornadaCerrada: jornada === "CERRADA",
      });
    }
  });

  it("con el día en auditoría o cerrado no se permite, aunque haya una caja abierta o sin sesión", () => {
    for (const jornada of ["EN_AUDITORIA", "CERRADA"] as const) {
      expect(decidirLaCaja(estado([caja("c1", "ABIERTA")], jornada))).toEqual({
        tipo: "NO_PERMITIDO",
        jornadaCerrada: jornada === "CERRADA",
      });
      expect(decidirLaCaja(estado([caja("c1", "SIN_SESION")], jornada))).toEqual({
        tipo: "NO_PERMITIDO",
        jornadaCerrada: jornada === "CERRADA",
      });
    }
  });
});

describe("decidirLaCajaParaCobrar (DEC-CAJ-175)", () => {
  it("una abierta no pregunta, aunque sea de una jornada anterior; con dos se elige", () => {
    expect(decidirLaCajaParaCobrar(estado([caja("c1", "ABIERTA", true)]))).toEqual({
      tipo: "LISTA",
      cajaId: "c1",
    });
    expect(
      decidirLaCajaParaCobrar(estado([caja("c1", "ABIERTA"), caja("c2", "ABIERTA", true)])),
    ).toEqual({ tipo: "ELEGIR", cajaIds: ["c1", "c2"] });
  });

  it("sin abierta o con el día en cierre o cerrado, igual que decidirLaCaja", () => {
    for (const e of [
      estado([caja("c1", "SIN_SESION")]),
      estado([caja("c1", "EN_CIERRE")]),
      estado([]),
      estado([caja("c1", "ABIERTA"), caja("c2", "ABIERTA")], "EN_AUDITORIA"),
      estado([caja("c1", "ABIERTA")], "CERRADA"),
    ]) {
      expect(decidirLaCajaParaCobrar(e)).toEqual(decidirLaCaja(e));
    }
  });

  it("devolver no cambia: con dos abiertas o una de otra jornada sigue cerrado", () => {
    expect(decidirLaCaja(estado([caja("c1", "ABIERTA", true)])).tipo).toBe("NO_PERMITIDO");
  });
});
