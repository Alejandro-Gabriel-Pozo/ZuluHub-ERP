import { conteoDe } from "./caja-cierre-del-dia-apoyo";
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
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras CP-2a, «anular un pago a cuenta o un anticipo» (anularPagoACuenta): el espejo del pago y el de TODAS sus retenciones (nada se borra), las imputaciones que hizo al pagar se deshacen y la deuda vuelve; el efectivo vuelve
 * a la caja (con la caja cerrada no se anula nada); un saldo a favor ya aplicado frena con ANTICIPO_APLICADO; I3 (anular dos veces deja un solo espejo); alcance por sucursal y autorización.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: anular un pago a cuenta", () => {
  let c: MontajeDeCompras;
  let l: ReturnType<typeof lecturas>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    l = lecturas(c);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const pagar = (m: MundoDePagos, extra: Record<string, unknown> = {}) =>
    c.casos.declararPagoACuenta(m.e.gerente, pagoACuenta(m, extra) as never);
  const anular = (
    m: MundoDePagos,
    pagoId: string,
    quien = m.e.gerente,
    motivo = "Se pagó mal",
    clave = nuevoId(),
  ) => c.casos.anularPagoACuenta(quien, { clave, pagoId, motivo });
  const auditorias = async (m: MundoDePagos) =>
    (await c.auditoria(m.e.empresa, "PAGO_A_CUENTA_ANULADO")).length;
  const espejos = (m: MundoDePagos) =>
    l.cuantos("pago_a_proveedor", "empresa_id = $1 and anula_a is not null", [m.e.empresa]);

  it("anular el pago deja el espejo del pago y de sus retenciones, espeja sus asientos (nada se borra) y la deuda de la factura vuelve", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00", {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "10000.00" }],
        imputaciones: [{ comprobanteId: f, importe: "12100.00" }],
        retenciones: [
          retencion({ importe: "1500.00" }),
          retencion({ tipo: "IVA", importe: "600.00" }),
        ],
      }),
    );
    expect(await l.pendiente(f)).toBe("0.00");
    expect(valorDe(await anular(m, r.pagoId))).toEqual({ anulado: true, yaExistia: false });
    // La deuda vuelve y el saldo también, por factura y por centro de costo.
    expect(await l.pendiente(f)).toBe("12100.00");
    expect(await l.saldo(m)).toBe("12100.00");
    expect(
      await c.filas(
        "select sucursal_id as s, saldo::text as saldo from saldo_de_parte_por_centro_de_costo where parte_id = $1 order by sucursal_id",
        [m.proveedor],
      ),
    ).toEqual(
      [
        { s: m.e.sucursal, saldo: "7260.00" },
        { s: m.e.otraSucursal, saldo: "4840.00" },
      ].sort((a, b) => (a.s < b.s ? -1 : 1)),
    );
    // Nada se borró: el pago, sus medios y sus retenciones siguen, con su espejo; los asientos tienen el suyo.
    expect([
      await l.cuantos("pago_a_proveedor", "id = $1", [r.pagoId]),
      await l.cuantos("retencion_de_pago", "pago_id = $1 and anula_a is null", [r.pagoId]),
    ]).toEqual([1, 2]);
    expect(
      await l.cuantos("retencion_de_pago", "pago_id = $1 and anula_a is not null", [r.pagoId]),
    ).toBe(2);
    expect(await espejos(m)).toBe(1);
    const asientos = await l.asientosDelPago(r.pagoId);
    expect(asientos.map((a) => [a.orden, a.naturaleza, a.importe])).toEqual([
      [1, "ORIGINAL", "-10000.00"],
      [11, "ORIGINAL", "-1500.00"],
      [12, "ORIGINAL", "-600.00"],
      [1, "ANULACION", "10000.00"],
      [11, "ANULACION", "1500.00"],
      [12, "ANULACION", "600.00"],
    ]);
    const [espejo] = await c.filas<{
      por: string;
      motivo: string;
      tipo: string;
      importe: string;
      anula_a: string;
    }>(
      "select registrado_por as por, motivo_de_anulacion as motivo, tipo, importe::text as importe, anula_a from pago_a_proveedor where anula_a = $1",
      [r.pagoId],
    );
    expect(espejo).toEqual({
      por: m.e.personaDelGerente,
      motivo: "Se pagó mal",
      tipo: "PAGO",
      importe: "10000.00",
      anula_a: r.pagoId,
    });
    expect(await auditorias(m)).toBe(1);
    // Y la factura se puede volver a pagar (con un pago normal: nada la ata ya al pago anulado).
    valorDe(
      await c.casos.declararPago(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: f,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      }),
    );
    expect(await l.saldo(m)).toBe("0.00");
  });

  it("I3: anular dos veces el mismo pago a cuenta (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, PAGO_YA_ANULADO; con la misma clave y otro motivo, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "QR", importe: "1210.00" }],
        imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
        retenciones: [retencion({ importe: "10.00" })],
      }),
    );
    const clave = nuevoId();
    expect(valorDe(await anular(m, r.pagoId, m.e.gerente, "Se pagó mal", clave))).toEqual({
      anulado: true,
      yaExistia: false,
    });
    // El mismo pedido, otra vez, aunque el estado ya cambió: devuelve lo hecho y no escribe.
    expect(valorDe(await anular(m, r.pagoId, m.e.gerente, "Se pagó mal", clave))).toEqual({
      anulado: true,
      yaExistia: true,
    });
    expect(await anular(m, r.pagoId)).toEqual({ ok: false, error: "PAGO_YA_ANULADO" });
    expect(await anular(m, r.pagoId, m.e.gerente, "Otro motivo", clave)).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    // La clave de otro pago no sirve para este.
    const otroPago = valorDe(await pagar(m, { medios: [{ medio: "QR", importe: "10.00" }] }));
    expect(await anular(m, otroPago.pagoId, m.e.gerente, "Se pagó mal", clave)).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect([
      await espejos(m),
      await auditorias(m),
      (await l.asientosDelPago(r.pagoId)).length,
    ]).toEqual([1, 1, 6]);
    // Un id que no es de un pago a cuenta, de otra empresa o un espejo: «no encontrado».
    const otra = await armarMundo(c);
    expect(codigoDe(await anular(m, nuevoId()))).toBe("PAGO_NO_ENCONTRADO");
    expect(codigoDe(await anular(otra, r.pagoId))).toBe("PAGO_NO_ENCONTRADO");
    const [{ id }] = (await c.filas<{ id: string }>(
      "select id from pago_a_proveedor where anula_a = $1",
      [r.pagoId],
    )) as [{ id: string }];
    expect(codigoDe(await anular(m, id))).toBe("PAGO_NO_ENCONTRADO");
    expect(codigoDe(await anular(m, r.pagoId, m.e.gerente, ""))).toBe("MOTIVO_REQUERIDO");
  });

  it("con efectivo, anular devuelve la plata a la caja en la misma transacción; con la caja en cierre NO se anula nada (EGRESO_DE_CAJA_NO_ANULABLE)", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const caja = await c.cajaAbierta(m.e, "5000.00");
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "EFECTIVO", importe: "1000.00" }],
        salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta" },
        imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
        retenciones: [retencion({ importe: "210.00" })],
      }),
    );
    const esperado = () =>
      c.filas<{ t: string }>(
        "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
        [caja.sesionId],
      );
    expect((await esperado())[0]?.t).toBe("4000.00");
    valorDe(await anular(m, r.pagoId));
    expect((await esperado())[0]?.t).toBe("5000.00");
    // Con la caja en cierre, el pago no se anula y no queda nada a medias.
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    const caja2 = await c.cajaAbierta(m.e, "5000.00");
    const s = valorDe(
      await pagar(m, {
        medios: [{ medio: "EFECTIVO", importe: "1210.00" }],
        salidaDeCaja: { cajaId: caja2.cajaId, motivo: "Pago a cuenta" },
        imputaciones: [{ comprobanteId: g, importe: "1210.00" }],
      }),
    );
    valorDe(await c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: caja2.sesionId }));
    const antes = [
      await espejos(m),
      (await l.asientosDelPago(s.pagoId)).length,
      await auditorias(m),
    ];
    expect(await anular(m, s.pagoId)).toEqual({ ok: false, error: "EGRESO_DE_CAJA_NO_ANULABLE" });
    expect([
      await espejos(m),
      (await l.asientosDelPago(s.pagoId)).length,
      await auditorias(m),
    ]).toEqual(antes);
    expect(await l.pendiente(g)).toBe("0.00");
    // Con la caja ya cerrada el motivo es propio: la pantalla dice cómo se corrige (DEC-COM-216).
    valorDe(
      await c.cajaCasos.cerrarSesion(m.e.gerente, {
        sesionId: caja2.sesionId,
        conteo: conteoDe("3790.00"),
        otros: [],
        conformeGeneral: false,
        observacion: null,
      }),
    );
    expect(await anular(m, s.pagoId)).toMatchObject({
      ok: false,
      error: { error: "DEVOLUCION_EN_CAJA", porque: "CAJA_CERRADA_PARA_ANULAR" },
    });
    expect(await l.pendiente(g)).toBe("0.00");
    // A-116: eligiendo una caja abierta, entra ahí y la deuda vuelve; repetir la misma clave no mete la plata otra vez.
    const hoy = await c.cajaAbierta(m.e, "100.00");
    const pedidoDeAnulacion = {
      clave: nuevoId(),
      pagoId: s.pagoId,
      motivo: "Error de carga",
      devolverEnCajaId: hoy.cajaId,
    };
    valorDe(await c.casos.anularPagoACuenta(m.e.gerente, pedidoDeAnulacion));
    expect(valorDe(await c.casos.anularPagoACuenta(m.e.gerente, pedidoDeAnulacion)).yaExistia).toBe(
      true,
    );
    expect(await l.pendiente(g)).toBe("1210.00");
    expect(
      await c.contar("select count(*) as n from movimiento_caja where sesion_id = $1", [
        hoy.sesionId,
      ]),
    ).toBe(2);
  });

  it("anular un anticipo sin aplicar espeja el crédito y sus retenciones; el saldo vuelve a cero", async () => {
    const m = await armarMundo(c);
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      retenciones: [retencion({ importe: "100.00" })],
    });
    void _i;
    const a = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    expect(await l.saldo(m)).toBe("-1100.00");
    valorDe(await anular(m, a.pagoId));
    expect(await l.saldo(m)).toBe("0.00");
    expect(
      await l.cuantos("pago_a_proveedor", "anula_a = $1 and tipo = 'ANTICIPO'", [a.pagoId]),
    ).toBe(1);
  });

  it("anular un anticipo con una aplicación vigente es ANTICIPO_APLICADO y no cambia nada (primero se deshace la aplicación)", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {});
    void _i;
    const a = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    // La aplicación posterior la hace el caso de uso de CP-2a-2; acá se simula con SQL directo del libro (una imputación del crédito contra el cargo).
    const [{ credito, cargo }] = (await c.filas<{ credito: string; cargo: string }>(
      `select (select id from asiento_de_saldo where origen_id = $1 and origen_orden = 1) as credito,
              (select id from asiento_de_saldo where origen_id = $2 and origen_tipo = 'compras.factura') as cargo`,
      [a.pagoId, f],
    )) as [{ credito: string; cargo: string }];
    await c.filas(
      `insert into imputacion_de_saldo (empresa_id, numero, saldante_id, saldado_id, parte_id, sentido, importe, clave_idempotencia, huella, registrado_por)
       values ($1, 1, $2, $3, $4, 'A_PAGAR', 400.00, $5, $6, $7)`,
      [m.e.empresa, credito, cargo, m.proveedor, nuevoId(), "a".repeat(64), m.e.personaDelGerente],
    );
    expect(await l.cuantos("imputacion_de_saldo", "saldante_id = $1", [credito])).toBe(1);
    const saldoAntes = await l.saldo(m);
    expect(saldoAntes).toBe("210.00");
    expect(await anular(m, a.pagoId)).toEqual({ ok: false, error: "ANTICIPO_APLICADO" });
    expect(await espejos(m)).toBe(0);
    expect(await auditorias(m)).toBe(0);
    expect(await l.saldo(m)).toBe(saldoAntes);
    expect(await l.pendiente(f)).toBe("810.00");
  });

  it("AUTORIZACIÓN Y ALCANCE: el operador no anula (SIN_PERMISO); con alcance de una sola sucursal solo se anula lo imputado a ella; un pago sin facturas, solo con TODAS", async () => {
    const m = await armarMundo(c);
    const propia = await gastoDe(c, m, "1000.00", "1210.00");
    const ajena = await gastoDe(c, m, "1000.00", "1210.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const rPropia = valorDe(
      await pagar(m, {
        medios: [{ medio: "QR", importe: "100.00" }],
        imputaciones: [{ comprobanteId: propia, importe: "100.00" }],
      }),
    );
    const rAjena = valorDe(
      await pagar(m, {
        medios: [{ medio: "QR", importe: "100.00" }],
        imputaciones: [{ comprobanteId: ajena, importe: "100.00" }],
      }),
    );
    const sinFacturas = valorDe(await pagar(m, { medios: [{ medio: "QR", importe: "100.00" }] }));
    expect(codigoDe(await anular(m, rPropia.pagoId, m.e.operador))).toBe("SIN_PERMISO");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigoDe(await anular(m, rAjena.pagoId, m.e.administrador))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(codigoDe(await anular(m, sinFacturas.pagoId, m.e.administrador))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(await espejos(m)).toBe(0);
      valorDe(await anular(m, rPropia.pagoId, m.e.administrador));
    } finally {
      c.alcances.delete(persona);
    }
    expect(await espejos(m)).toBe(1);
  });

  it("ALCANCE DE LA CAJA: quien anula tiene que alcanzar la caja de la que salió el efectivo; si no, no se anula nada", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const cajaAjena = await c.cajaAbierta({ ...m.e, sucursal: m.e.otraSucursal }, "5000.00");
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "EFECTIVO", importe: "1210.00" }],
        salidaDeCaja: { cajaId: cajaAjena.cajaId, motivo: "Pago a cuenta" },
        imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
      }),
    );
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(await anular(m, r.pagoId, m.e.administrador)).toEqual({
        ok: false,
        error: "CAJA_DE_OTRA_SUCURSAL",
      });
      expect(await espejos(m)).toBe(0);
    } finally {
      c.alcances.delete(persona);
    }
    valorDe(await anular(m, r.pagoId));
  });
});
