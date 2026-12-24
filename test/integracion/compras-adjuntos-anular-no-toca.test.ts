import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, pagoACuenta } from "./compras-pago-a-cuenta-apoyo";

/**
 * Anular un archivo adjunto NO cambia la factura, su saldo ni los pagos (dueño, DEC-COM-242): se compara la base entera de esas tablas antes y después, y solo cambian el adjunto (su espejo) y la auditoría.
 * Previene: que una anulación de archivo arrastre un efecto contable.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const TABLAS = [
  "comprobante_de_proveedor",
  "pago_a_proveedor",
  "medio_de_pago_a_proveedor",
  "asiento_de_saldo",
  "imputacion_de_saldo",
  "saldo_de_asiento",
  "saldo_de_imputacion",
  "movimiento_de_dinero",
] as const;

describe.skipIf(base === null)("compras: anular un adjunto no toca la plata", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  it("la factura, sus pagos y el libro del proveedor quedan iguales; solo nace el espejo", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    // Un pago que salda la factura: su saldo y el libro del proveedor tienen con qué cambiar.
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "12100.00" }],
          imputaciones: [{ comprobanteId: factura, importe: "12100.00" }],
        }) as never,
      ),
    );
    const bytes = new TextEncoder().encode("contenido");
    const subidaId = nuevoId();
    valorDe(
      await c.casos.pedirSubidaDeAdjunto(m.e.gerente, {
        subidaId,
        objetivo: { tipo: "COMPROBANTE", id: factura },
        nombre: "Factura.pdf",
        tipo: "application/pdf",
        tamanoEnBytes: bytes.length,
        huellaSha256: createHash("sha256").update(bytes).digest("hex"),
      }),
    );
    c.almacen.subir(`pendientes/${m.e.empresa}/${subidaId}`, bytes, "application/pdf");
    valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }));

    const foto = async (): Promise<string> => {
      const partes: unknown[] = [];
      for (const tabla of TABLAS)
        partes.push(
          await c.filas(
            `select to_jsonb(t) as fila from ${tabla} t where empresa_id = $1 order by 1`,
            [m.e.empresa],
          ),
        );
      return JSON.stringify(partes);
    };
    const antes = await foto();
    // La foto no es vacía: si lo fuera, «igual» no diría nada.
    expect(antes).toContain("12100");
    valorDe(await c.casos.anularAdjunto(m.e.gerente, { adjuntoId: subidaId, motivo: "Por error" }));
    expect(await foto()).toBe(antes);
    expect(
      await c.contar("select count(*) as n from archivo_adjunto where empresa_id = $1", [
        m.e.empresa,
      ]),
    ).toBe(2);
  });
});
