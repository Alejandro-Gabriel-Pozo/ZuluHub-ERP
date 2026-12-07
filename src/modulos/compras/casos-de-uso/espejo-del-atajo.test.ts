import { describe, expect, it, vi } from "vitest";
import { empresaId, personaId } from "../../../primitivas/identificadores/marca";
import { espejarLasConciliacionesDelAtajo } from "./espejo-del-atajo";

/**
 * El espejo de las conciliaciones del atajo no toca nada con un comprobante GASTO (0129): un gasto no tiene recepción ni conciliaciones, y el sello de una conciliación nunca es GASTO (su restricción no lo acepta).
 * Con cualquier otro sello sí consulta las conciliaciones del comprobante.
 */
const EMPRESA = empresaId("0b0b0b0b-1111-4222-8333-444444444444");
const PERSONA = personaId("0c0c0c0c-1111-4222-8333-444444444444");
const COMPROBANTE = "0d0d0d0d-1111-4222-8333-444444444444";

const armar = () => {
  const conciliacionesDe = vi.fn(() => Promise.resolve([]));
  return {
    conciliacionesDe,
    tx: { conciliacionesDeCompra: { conciliacionesDe } } as unknown as Parameters<
      typeof espejarLasConciliacionesDelAtajo
    >[0],
  };
};

describe("espejarLasConciliacionesDelAtajo", () => {
  it("con un comprobante GASTO no consulta ni escribe nada", async () => {
    const { tx, conciliacionesDe } = armar();
    await espejarLasConciliacionesDelAtajo(tx, EMPRESA, PERSONA, {
      id: COMPROBANTE,
      nivel: "GASTO",
    });
    expect(conciliacionesDe).not.toHaveBeenCalled();
  });

  it("con un comprobante de una compra (N1 o N2) consulta sus conciliaciones", async () => {
    for (const nivel of ["COMPRA_SIMPLE", "CON_COMPROBANTE"] as const) {
      const { tx, conciliacionesDe } = armar();
      await espejarLasConciliacionesDelAtajo(tx, EMPRESA, PERSONA, { id: COMPROBANTE, nivel });
      expect(conciliacionesDe).toHaveBeenCalledExactlyOnceWith(EMPRESA, COMPROBANTE);
    }
  });
});
