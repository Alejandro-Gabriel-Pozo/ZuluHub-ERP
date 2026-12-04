import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras CP-2a-3, condición del dueño: si el MISMO pedido llega dos veces (doble clic, reintento) el servidor devuelve el resultado original (`yaExistia`) y no un error, AUNQUE el estado ya haya cambiado entre medio (el pago
 * se anuló, la aplicación se deshizo, la retención se anuló). La misma clave con otro contenido es `CLAVE_REUTILIZADA`; otra clave sobre algo ya anulado sigue siendo `PAGO_YA_ANULADO` / `RETENCION_YA_ANULADA`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: repetir un pedido después de que cambió el estado", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string => codigoDe(r);
  const anularPago = (m: MundoDePagos, pagoId: string) =>
    c.casos.anularPagoACuenta(m.e.gerente, { clave: nuevoId(), pagoId, motivo: "Se pagó mal" });

  it("declarar un pago a cuenta otra vez (misma clave) después de anularlo devuelve el pago y el excedente originales", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const pedido = pagoACuenta(m, {
      medios: [{ medio: "TRANSFERENCIA", importe: "1500.00" }],
      imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
      retenciones: [retencion({ importe: "50.00" })],
    });
    const primero = valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never));
    expect(primero.excedente).toBe("340.00");
    valorDe(await anularPago(m, primero.pagoId));
    const otra = valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never));
    expect(otra).toEqual({ pagoId: primero.pagoId, yaExistia: true, excedente: "340.00" });
    expect(
      await c.contar("select count(*) as n from pago_a_proveedor where empresa_id = $1", [
        m.e.empresa,
      ]),
    ).toBe(2);
  });

  it("registrar un anticipo otra vez (misma clave) después de anularlo devuelve el anticipo original; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      retenciones: [retencion({ importe: "100.00" })],
    });
    void _i;
    const primero = valorDe(
      await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never),
    );
    valorDe(await anularPago(m, primero.pagoId));
    const otra = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    expect(otra).toEqual({
      pagoId: primero.pagoId,
      yaExistia: true,
      excedente: primero.excedente,
    });
    expect(
      codigo(
        await c.casos.registrarAnticipoAProveedor(m.e.gerente, {
          ...pedido,
          medios: [{ medio: "TRANSFERENCIA", importe: "999.00" }],
        } as never),
      ),
    ).toBe("CLAVE_REUTILIZADA");
  });

  it("aplicar un anticipo otra vez (misma clave) después de deshacer la aplicación devuelve yaExistia y no aplica de nuevo", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {});
    void _i;
    const a = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    const clave = nuevoId();
    const aplicar = () =>
      c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave,
        pagoId: a.pagoId,
        comprobanteId: f,
        importe: "400.00",
      });
    expect(valorDe(await aplicar())).toEqual({ yaExistia: false });
    valorDe(
      await c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        comprobanteId: f,
        motivo: "Aplicado a la factura equivocada",
      }),
    );
    expect(valorDe(await aplicar())).toEqual({ yaExistia: true });
    expect(
      await c.contar(
        "select count(*) as n from imputacion_de_saldo where saldado_id in (select id from asiento_de_saldo where origen_id = $1) and importe > 0",
        [f],
      ),
    ).toBe(1);
  });

  it("deshacer una aplicación otra vez (misma clave) después de anular el pago devuelve yaExistia", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {});
    void _i;
    const a = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    valorDe(
      await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        comprobanteId: f,
        importe: "400.00",
      }),
    );
    const clave = nuevoId();
    const deshacer = () =>
      c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
        clave,
        pagoId: a.pagoId,
        comprobanteId: f,
        motivo: "Aplicado a la factura equivocada",
      });
    expect(valorDe(await deshacer())).toEqual({ yaExistia: false });
    valorDe(await anularPago(m, a.pagoId));
    expect(valorDe(await deshacer())).toEqual({ yaExistia: true });
    // Otra clave sobre un pago ya anulado sigue siendo un error.
    expect(
      codigo(
        await c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
          clave: nuevoId(),
          pagoId: a.pagoId,
          comprobanteId: f,
          motivo: "Otra vez",
        }),
      ),
    ).toBe("PAGO_YA_ANULADO");
  });

  it("completar los datos otra vez (misma clave) después de anular la retención devuelve la versión original", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00");
    const r = valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "10000.00" }],
          imputaciones: [{ comprobanteId: f, importe: "12100.00" }],
          retenciones: [retencion({ importe: "2100.00" })],
        }) as never,
      ),
    );
    const retencionId = (
      await c.filas<{ id: string }>(
        "select id from retencion_de_pago where pago_id = $1 and anula_a is null",
        [r.pagoId],
      )
    )[0]?.id as string;
    const clave = nuevoId();
    const completar = () =>
      c.casos.completarDatosDeRetencion(m.e.gerente, {
        clave,
        retencionId,
        versionVista: 0,
        regimen: "Ganancias 078",
      });
    expect(valorDe(await completar())).toEqual({ version: 1, yaExistia: false, yaEstaba: false });
    valorDe(
      await c.casos.anularRetencionDePago(m.e.gerente, {
        clave: nuevoId(),
        retencionId,
        motivo: "Certificado mal emitido",
      }),
    );
    expect(valorDe(await completar())).toEqual({ version: 1, yaExistia: true, yaEstaba: false });
  });
  it("ALCANCE: repetir un pedido no devuelve lo hecho (ni el excedente) a quien no alcanza las sucursales que el pago tocó", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const pedido = pagoACuenta(m, {
      medios: [{ medio: "TRANSFERENCIA", importe: "1500.00" }],
      imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
    });
    const primero = valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never));
    const claveDeAnular = nuevoId();
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: claveDeAnular,
        pagoId: primero.pagoId,
        motivo: "Se pagó mal",
      }),
    );
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigo(await c.casos.declararPagoACuenta(m.e.administrador, pedido as never))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(
        codigo(
          await c.casos.anularPagoACuenta(m.e.administrador, {
            clave: claveDeAnular,
            pagoId: primero.pagoId,
            motivo: "Se pagó mal",
          }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    } finally {
      c.alcances.delete(persona);
    }
    // Quien sí alcanza lo ve igual que la primera vez.
    expect(valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never))).toMatchObject({
      yaExistia: true,
      excedente: primero.excedente,
    });
  });
});
