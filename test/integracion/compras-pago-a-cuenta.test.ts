import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  lecturas,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: el pago a cuenta (humo)", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  it("transferido 90.000 + retención 10.000 cancela 100.000", async () => {
    const m: MundoDePagos = await armarMundo(c);
    const l = lecturas(c);
    const f = await gastoDe(c, m, "82644.63", "100000.00");
    expect(await l.pendiente(f)).toBe("100000.00");
    const r = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "90000.00" }],
          imputaciones: [{ comprobanteId: f, importe: "100000.00" }],
          retenciones: [retencion({ importe: "10000.00" })],
        }) as never,
      ),
    );
    expect(r.yaExistia).toBe(false);
    expect(await l.pendiente(f)).toBe("0.00");
    expect(await l.saldo(m)).toBe("0.00");
    console.log(await l.asientosDelPago(r.pagoId));
    expect(nuevoId()).toBeTruthy();
  });
});
