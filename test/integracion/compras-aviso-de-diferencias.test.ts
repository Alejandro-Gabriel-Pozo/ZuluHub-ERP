import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { comprobantesConAviso } from "../../src/composicion/aviso-de-diferencias-web";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armar, conDiferencias, esperar } from "./compras-diferencias-apoyo";

/**
 * El aviso de «diferencias sin resolver» al pagar (DEC-COM-228), por la composición y con base real: cuenta las abiertas y las que esperan documento, solo en tres vías, filtrado por empresa y sucursal, y no cambia el pago.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("aviso de diferencias al pagar", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
    c.encenderPerilla("conciliacion_de_tres_vias");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const conDos = async () => conDiferencias(await armar(c));
  const avisan = async (quien: ContextoOperativo, ids: readonly string[]) => [
    ...(await comprobantesConAviso(
      { consultas: () => c.consultas, respuesta: { registrar: () => undefined } },
      quien,
      ids,
    )),
  ];

  it("avisa con abiertas y con esperando documento; con todas resueltas no", async () => {
    const x = await conDos();
    expect(await avisan(x.e.gerente, [x.factura, nuevoId()])).toEqual([x.factura]);
    expect(await avisan(x.e.administrador, [x.factura])).toEqual([x.factura]);
    valorDe(
      await c.casos.resolverDiferencia(x.e.gerente, {
        diferenciaId: x.precio,
        resolucion: "ACEPTADA",
        motivo: "Precio conversado",
      }),
    );
    await esperar(x, x.cantidad);
    expect(await avisan(x.e.gerente, [x.factura])).toEqual([x.factura]);
    const resuelto = await conDos();
    for (const diferenciaId of [resuelto.precio, resuelto.cantidad]) {
      valorDe(
        await c.casos.resolverDiferencia(resuelto.e.gerente, {
          diferenciaId,
          resolucion: "ACEPTADA",
          motivo: "Está bien",
        }),
      );
    }
    expect(await avisan(resuelto.e.gerente, [resuelto.factura])).toEqual([]);
  });

  it("aislamiento: ni otra empresa, ni quien no alcanza la sucursal, ni quien no puede pagar", async () => {
    const x = await conDos();
    const otra = await armar(c);
    expect(await avisan(otra.e.gerente, [x.factura])).toEqual([]);
    expect(await avisan(x.e.operador, [x.factura])).toEqual([]);
    expect(await avisan(x.e.gerente, ["no-es-un-id"])).toEqual([]);
    try {
      c.alcances.set(x.e.personaDelGerente, [x.e.otraSucursal]);
      expect(await avisan(x.e.gerente, [x.factura])).toEqual([]);
      c.alcances.set(x.e.personaDelGerente, []);
      expect(await avisan(x.e.gerente, [x.factura])).toEqual([]);
      c.alcances.set(x.e.personaDelGerente, [x.e.sucursal]);
      expect(await avisan(x.e.gerente, [x.factura])).toEqual([x.factura]);
    } finally {
      c.alcances.delete(x.e.personaDelGerente);
    }
  });

  it("fuera de tres vías no avisa", async () => {
    const x = await conDos();
    await c.dueno.query(
      "update configuracion_de_compras set nivel = 'RECEPCION_SEPARADA' where empresa_id = $1",
      [x.e.empresa],
    );
    expect(await avisan(x.e.gerente, [x.factura])).toEqual([]);
  });

  it("el aviso no frena ni cambia el pago: se paga igual y repetirlo deja UN pago", async () => {
    const x = await conDos();
    expect(await avisan(x.e.gerente, [x.factura])).toEqual([x.factura]);
    const pedido = {
      clave: nuevoId(),
      comprobanteId: x.factura,
      fechaDePago: "2026-10-11",
      medio: "TRANSFERENCIA" as const,
    };
    const dos = await Promise.all([
      c.casos.declararPago(x.e.gerente, pedido),
      c.casos.declararPago(x.e.gerente, pedido),
    ]);
    expect(dos.map((r) => valorDe(r).pagoId)).toEqual([
      valorDe(dos[0]).pagoId,
      valorDe(dos[0]).pagoId,
    ]);
    expect(
      await c.contar("select count(*) as n from pago_de_comprobante where empresa_id = $1", [
        x.e.empresa,
      ]),
    ).toBe(1);
  });
});
