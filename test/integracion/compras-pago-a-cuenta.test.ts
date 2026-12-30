import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { crearCasosDeUsoDeCompras } from "../../src/modulos/compras/publico";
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
 * Compras CP-2a, «pagar a cuenta» (declararPagoACuenta): con la base real, los casos de uso reales, el libro y la caja reales. Idempotencia (I1), dinero (transferido + retenciones cancelan la factura; la caja se mueve solo
 * por lo transferido en efectivo; el excedente queda a favor; «lo más antiguo» lo reparte el servidor), atomicidad (sin caja abierta, o si falla el libro, no queda nada), aislamiento entre empresas, autorización y alcance por
 * sucursal, y la convivencia con `declararPago` y con anular el gasto. La concurrencia y las anulaciones, en sus propios archivos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: el pago a cuenta", () => {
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

  /** El código del error, también cuando viene con datos (`{ error, pagoId }`). */
  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);
  const pagar = (m: MundoDePagos, extra: Record<string, unknown> = {}, quien = m.e.gerente) =>
    c.casos.declararPagoACuenta(quien, pagoACuenta(m, extra) as never);

  const auditorias = async (m: MundoDePagos) =>
    (await c.auditoria(m.e.empresa, "PAGO_A_CUENTA_DECLARADO")).length;
  const pagos = (m: MundoDePagos) =>
    l.cuantos("pago_a_proveedor", "empresa_id = $1 and anula_a is null", [m.e.empresa]);
  const asientos = (m: MundoDePagos) =>
    l.cuantos("asiento_de_saldo", "empresa_id = $1 and origen_tipo = 'compras.pago_a_proveedor'", [
      m.e.empresa,
    ]);
  const egresos = (sesionId: string) =>
    c.contar(
      "select count(*) as n from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'",
      [sesionId],
    );
  /** Ninguna huella de pago en toda la empresa: para probar que un rechazo no dejó nada a medias. */
  const nada = async (m: MundoDePagos) =>
    expect([await pagos(m), await asientos(m), await auditorias(m)]).toEqual([0, 0, 0]);

  it("DEC-COM-281: a un proveedor desactivado se le paga lo que se le debe; dejar saldo a favor no, y no queda nada a medias", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    await c.dueno.query("update parte set estado = 'INACTIVA' where id = $1", [m.proveedor]);
    const conSobrante = await pagar(m, {
      medios: [{ medio: "TRANSFERENCIA", importe: "13000.00" }],
      imputaciones: [{ comprobanteId: factura, importe: "12100.00" }],
    });
    expect(codigo(conSobrante)).toBe("PROVEEDOR_NO_ENCONTRADO");
    expect(await pagos(m)).toBe(0);
    expect(await asientos(m)).toBe(0);
    expect(
      codigo(
        await pagar(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "12100.00" }],
          imputaciones: [{ comprobanteId: factura, importe: "12100.00" }],
        }),
      ),
    ).toBe("ok");
    expect(await pagos(m)).toBe(1);
  });

  it("DINERO: transferido 90.000 + retención 10.000 cancelan una factura de 100.000; la caja se mueve por 90.000 y no por las retenciones", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "82644.63", "100000.00");
    const caja = await c.cajaAbierta(m.e, "200000.00");
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "EFECTIVO", importe: "90000.00" }],
        salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta de la luz" },
        imputaciones: [{ comprobanteId: f, importe: "100000.00" }],
        retenciones: [retencion({ importe: "10000.00", numeroDeCertificado: "0001-00000007" })],
      }),
    );
    expect(r).toMatchObject({ yaExistia: false, excedente: "0.00" });
    expect(await l.asientosDelPago(r.pagoId)).toEqual([
      {
        orden: 1,
        clase: "PAGO_A_PROVEEDOR",
        importe: "-90000.00",
        naturaleza: "ORIGINAL",
        imputado: "90000.00",
      },
      {
        orden: 11,
        clase: "RETENCION_PRACTICADA",
        importe: "-10000.00",
        naturaleza: "ORIGINAL",
        imputado: "10000.00",
      },
    ]);
    expect(await l.pendiente(f)).toBe("0.00");
    expect(await l.saldo(m)).toBe("0.00");
    expect(
      await c.filas(
        "select importe::text as i from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'",
        [caja.sesionId],
      ),
    ).toEqual([{ i: "-90000.00" }]);
    const [pago] = await c.filas<Record<string, unknown>>(
      "select tipo, importe::text as importe, caja_id, proveedor_id, registrado_por from pago_a_proveedor where id = $1",
      [r.pagoId],
    );
    expect(pago).toEqual({
      tipo: "PAGO",
      importe: "90000.00",
      caja_id: caja.cajaId,
      proveedor_id: m.proveedor,
      registrado_por: m.e.personaDelGerente,
    });
    expect(
      await c.filas(
        "select numero, tipo, importe::text as importe, numero_de_certificado from retencion_de_pago where pago_id = $1",
        [r.pagoId],
      ),
    ).toEqual([
      { numero: 1, tipo: "GANANCIAS", importe: "10000.00", numero_de_certificado: "0001-00000007" },
    ]);
    expect(await auditorias(m)).toBe(1);
  });

  it("DINERO: pagar en partes (varios pagos a la misma factura) la va saldando y el centro de costo netea a cero al final", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00", {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "60" },
        { sucursalId: m.e.otraSucursal, porcentaje: "40" },
      ],
    });
    const porCentro = () =>
      c.filas<{ s: string | null; saldo: string }>(
        "select sucursal_id as s, saldo::text as saldo from saldo_de_parte_por_centro_de_costo where parte_id = $1 order by sucursal_id nulls last",
        [m.proveedor],
      );
    valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "5000.00" }],
        imputaciones: [{ comprobanteId: f, importe: "5000.00" }],
      }),
    );
    expect(await l.pendiente(f)).toBe("7100.00");
    expect(await l.saldo(m)).toBe("7100.00");
    const parcial = await porCentro();
    expect(parcial.reduce((t, x) => t + Number(x.saldo), 0)).toBeCloseTo(7100, 2);
    valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "7100.00" }],
        imputaciones: [{ comprobanteId: f, importe: "7100.00" }],
      }),
    );
    expect(await l.pendiente(f)).toBe("0.00");
    expect(await l.saldo(m)).toBe("0.00");
    expect((await porCentro()).map((x) => x.saldo)).toEqual(["0.00", "0.00"]);
  });

  it("DINERO: un pago a varias facturas con una retención reparte lo cancelado y la distribución por centro de costo suma exacta", async () => {
    const m = await armarMundo(c);
    const a = await gastoDe(c, m, "1000.00", "1210.00");
    const b = await gastoDe(c, m, "2000.00", "2420.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "3000.01" }],
        imputaciones: [
          { comprobanteId: a, importe: "1210.00" },
          { comprobanteId: b, importe: "2420.00" },
        ],
        retenciones: [retencion({ importe: "629.99" })],
      }),
    );
    expect(r.excedente).toBe("0.00");
    expect([await l.pendiente(a), await l.pendiente(b)]).toEqual(["0.00", "0.00"]);
    expect(await l.saldo(m)).toBe("0.00");
    // Cada asiento tiene su distribución y suma lo suyo (lo exige la base al confirmar); el total por centro es cero.
    const centros = await c.filas<{ saldo: string }>(
      "select saldo::text as saldo from saldo_de_parte_por_centro_de_costo where parte_id = $1",
      [m.proveedor],
    );
    expect(centros.every((x) => x.saldo === "0.00")).toBe(true);
    const asientosDelPago = await l.asientosDelPago(r.pagoId);
    expect(asientosDelPago.map((x) => [x.orden, x.importe, x.imputado])).toEqual([
      [1, "-3000.01", "3000.01"],
      [11, "-629.99", "629.99"],
    ]);
  });

  it("el excedente queda como CREDITO_A_FAVOR por la diferencia, sin confirmación, y el saldo es negativo por ese importe", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "2000.00" }],
        imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
      }),
    );
    expect(r.excedente).toBe("790.00");
    expect(await l.asientosDelPago(r.pagoId)).toEqual([
      {
        orden: 1,
        clase: "PAGO_A_PROVEEDOR",
        importe: "-1210.00",
        naturaleza: "ORIGINAL",
        imputado: "1210.00",
      },
      {
        orden: 2,
        clase: "CREDITO_A_FAVOR",
        importe: "-790.00",
        naturaleza: "ORIGINAL",
        imputado: "0.00",
      },
    ]);
    expect(await l.saldo(m)).toBe("-790.00");
    // Pedir imputar más de lo pendiente de la factura: se topa con lo pendiente y el resto va a crédito.
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    const s = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "5000.00" }],
        imputaciones: [{ comprobanteId: g, importe: "5000.00" }],
      }),
    );
    expect(s.excedente).toBe("3790.00");
    expect(await l.pendiente(g)).toBe("0.00");
    expect(await l.saldo(m)).toBe("-4580.00");
    // Sin ninguna factura, todo lo transferido es saldo a favor.
    const t = valorDe(await pagar(m, { medios: [{ medio: "QR", importe: "100.00" }] }));
    expect(t.excedente).toBe("100.00");
    expect(await l.saldo(m)).toBe("-4680.00");
  });

  it("«lo más antiguo» lo reparte el servidor por vencimiento y luego antigüedad, hasta lo pendiente de cada factura", async () => {
    const m = await armarMundo(c);
    const tarde = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-12-01" });
    const temprano = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-11-01" });
    const medio = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-11-15" });
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "2000.00" }],
        imputaciones: undefined,
        loMasAntiguo: true,
      }),
    );
    expect(r.excedente).toBe("0.00");
    expect([
      await l.pendiente(temprano),
      await l.pendiente(medio),
      await l.pendiente(tarde),
    ]).toEqual(["0.00", "420.00", "1210.00"]);
    // Si sobra, el excedente es a favor: pagar de más lo que queda abierto.
    const s = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "2000.00" }],
        imputaciones: undefined,
        loMasAntiguo: true,
      }),
    );
    expect(s.excedente).toBe("370.00");
    expect([await l.pendiente(medio), await l.pendiente(tarde)]).toEqual(["0.00", "0.00"]);
    expect(await l.saldo(m)).toBe("-370.00");
  });

  it("DINERO: se rechazan la retención en cero o sin tipo, la moneda que no es pesos, el importe sobre el tope y un medio sin importe, sin escribir nada", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const caso = async (extra: Record<string, unknown>, esperado: string) => {
      expect(
        codigo(
          await pagar(m, { imputaciones: [{ comprobanteId: f, importe: "1210.00" }], ...extra }),
        ),
      ).toBe(esperado);
    };
    await caso({ retenciones: [{ tipo: "GANANCIAS", importe: "0.00" }] }, "RETENCION_INVALIDA");
    await caso({ retenciones: [{ importe: "10.00" }] }, "RETENCION_INVALIDA");
    await caso({ retenciones: [{ tipo: "OTRA", importe: "10.00" }] }, "RETENCION_INVALIDA");
    await caso({ moneda: "USD" }, "MONEDA_NO_SOPORTADA");
    await caso(
      { medios: [{ medio: "TRANSFERENCIA", importe: "1000000000.00" }] },
      "MEDIO_INVALIDO",
    );
    await caso({ medios: [{ medio: "TRANSFERENCIA" }] }, "MEDIO_INVALIDO");
    await caso(
      { medios: [{ medio: "TRANSFERENCIA", importe: "10.00" }] },
      "IMPUTACIONES_EXCEDEN_LO_CANCELADO",
    );
    await caso({ fechaDePago: "2026-10-12" }, "FECHA_INVALIDA");
    await caso({ clave: "no-es-uuid" }, "IDENTIFICADOR_INVALIDO");
    await nada(m);
    expect(await l.pendiente(f)).toBe("1210.00");
  });

  it("I1: el mismo pago a cuenta dos veces (misma clave) deja un pago, un asiento por clase, un egreso y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const caja = await c.cajaAbierta(m.e, "5000.00");
    const pedido = pagoACuenta(m, {
      medios: [{ medio: "EFECTIVO", importe: "2000.00" }],
      salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta" },
      imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
      retenciones: [retencion({ importe: "50.00" })],
    });
    const primero = valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never));
    const otra = valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never));
    expect(otra).toEqual({
      pagoId: primero.pagoId,
      yaExistia: true,
      excedente: primero.excedente,
    });
    expect(await pagos(m)).toBe(1);
    expect((await l.asientosDelPago(primero.pagoId)).map((a) => [a.orden, a.clase])).toEqual([
      [1, "PAGO_A_PROVEEDOR"],
      [2, "CREDITO_A_FAVOR"],
      [11, "RETENCION_PRACTICADA"],
    ]);
    expect(await egresos(caja.sesionId)).toBe(1);
    expect(await auditorias(m)).toBe(1);
    expect(await l.cuantos("retencion_de_pago", "pago_id = $1", [primero.pagoId])).toBe(1);
    expect(await l.cuantos("medio_de_pago_a_proveedor", "pago_id = $1", [primero.pagoId])).toBe(1);
    expect(await l.pendiente(f)).toBe("0.00");
    // La misma clave con OTRO contenido: no se pisa.
    for (const distinto of [
      { ...pedido, fechaDePago: "2026-10-10" },
      { ...pedido, retenciones: [retencion({ importe: "51.00" })] },
      { ...pedido, imputaciones: [] },
      {
        ...pedido,
        proveedorId: m.proveedor,
        loMasAntiguo: undefined,
        medios: [{ medio: "EFECTIVO", importe: "2001.00" }],
      },
    ]) {
      expect(codigoDe(await c.casos.declararPagoACuenta(m.e.gerente, distinto as never))).toBe(
        "CLAVE_REUTILIZADA",
      );
    }
    expect([await pagos(m), await egresos(caja.sesionId), await auditorias(m)]).toEqual([1, 1, 1]);
  });

  it("ATOMICIDAD: con efectivo y sin caja abierta no queda pago, asiento ni imputación y se puede reintentar por otro medio", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    // Una caja de la sucursal sin sesión abierta.
    const cajaId = (
      await c.filas<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Sin abrir') returning id",
        [m.e.empresa, m.e.sucursal],
      )
    )[0]?.id as string;
    const clave = nuevoId();
    const pedido = {
      clave,
      medios: [{ medio: "EFECTIVO", importe: "1210.00" }],
      salidaDeCaja: { cajaId, motivo: "Pago a cuenta" },
      imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
    };
    expect(codigo(await pagar(m, pedido))).toBe("SIN_SESION_ABIERTA");
    await nada(m);
    expect(await l.pendiente(f)).toBe("1210.00");
    // Sin la salida de caja con efectivo, ni siquiera entra.
    expect(codigo(await pagar(m, { ...pedido, salidaDeCaja: undefined }))).toBe(
      "SALIDA_DE_CAJA_INVALIDA",
    );
    // Por transferencia sí, con la misma clave (nada quedó a medias).
    valorDe(
      await pagar(m, {
        ...pedido,
        medios: [{ medio: "TRANSFERENCIA", importe: "1210.00" }],
        salidaDeCaja: undefined,
      }),
    );
    expect(await l.pendiente(f)).toBe("0.00");
  });

  it("ATOMICIDAD: si falla el libro después de asentar el pago y las retenciones (o la imputación), no queda ni el pago ni el egreso", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const caja = await c.cajaAbierta(m.e, "5000.00");
    const real = c.dependencias.libroDeProveedores;
    const roto = crearCasosDeUsoDeCompras({
      ...c.dependencias,
      libroDeProveedores: {
        ...real,
        registrarPagoACuenta: async (...a) => {
          // Hace todo (pago, asientos, imputaciones) y recién entonces falla: lo hecho se tiene que deshacer entero.
          await real.registrarPagoACuenta(...a);
          throw new Error("falla inyectada en el libro");
        },
      },
    });
    const pedido = pagoACuenta(m, {
      medios: [{ medio: "EFECTIVO", importe: "1210.00" }],
      salidaDeCaja: { cajaId: caja.cajaId, motivo: "Pago a cuenta" },
      imputaciones: [{ comprobanteId: f, importe: "1210.00" }],
      retenciones: [retencion({ importe: "10.00" })],
    });
    await expect(roto.declararPagoACuenta(m.e.gerente, pedido as never)).rejects.toThrow(
      "falla inyectada",
    );
    await nada(m);
    expect(await egresos(caja.sesionId)).toBe(0);
    expect(await l.cuantos("retencion_de_pago", "empresa_id = $1", [m.e.empresa])).toBe(0);
    expect(await l.cuantos("medio_de_pago_a_proveedor", "empresa_id = $1", [m.e.empresa])).toBe(0);
    expect(await l.pendiente(f)).toBe("1210.00");
    // Y el mismo pedido, ya sin la falla, anda.
    valorDe(await c.casos.declararPagoACuenta(m.e.gerente, pedido as never));
    expect(await l.pendiente(f)).toBe("0.00");
    expect(await egresos(caja.sesionId)).toBe(1);
  });

  it("AISLAMIENTO: el proveedor, la factura o la caja de otra empresa son «no encontrados» y no se escribe nada", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    const fAjena = await gastoDe(c, otra, "1000.00", "1210.00");
    const fPropia = await gastoDe(c, m, "1000.00", "1210.00");
    const cajaAjena = await c.cajaAbierta(otra.e, "5000.00");
    expect(codigo(await pagar({ ...m, proveedor: otra.proveedor }))).toBe(
      "PROVEEDOR_NO_ENCONTRADO",
    );
    expect(
      codigo(await pagar(m, { imputaciones: [{ comprobanteId: fAjena, importe: "100.00" }] })),
    ).toBe("COMPROBANTE_NO_ENCONTRADO");
    expect(
      codigo(
        await pagar(m, {
          medios: [{ medio: "EFECTIVO", importe: "100.00" }],
          salidaDeCaja: { cajaId: cajaAjena.cajaId, motivo: "Pago" },
          imputaciones: [{ comprobanteId: fPropia, importe: "100.00" }],
        }),
      ),
    ).toBe("CAJA_NO_ENCONTRADA");
    // Una factura de otro proveedor de la MISMA empresa tampoco: no se mezclan proveedores.
    const otroProveedor = await c.proveedor(m.e.operador, {
      condicionIva: "RESPONSABLE_INSCRIPTO",
    });
    expect(
      codigo(
        await pagar(
          { ...m, proveedor: otroProveedor },
          { imputaciones: [{ comprobanteId: fPropia, importe: "100.00" }] },
        ),
      ),
    ).toBe("COMPROBANTE_NO_ENCONTRADO");
    await nada(m);
    await nada(otra);
    expect(await l.pendiente(fPropia)).toBe("1210.00");
    expect(await l.pendiente(fAjena)).toBe("1210.00");
  });

  it("AUTORIZACIÓN: el operador no paga (SIN_PERMISO) y se rechaza antes de leer nada; el gerente de una sola sucursal no paga una factura de otra, ni un pago que no imputa a ninguna", async () => {
    const m = await armarMundo(c);
    const propia = await gastoDe(c, m, "1000.00", "1210.00");
    const ajena = await gastoDe(c, m, "1000.00", "1210.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    expect(
      codigo(
        await pagar(
          m,
          { proveedorId: nuevoId(), imputaciones: [{ comprobanteId: nuevoId(), importe: "1.00" }] },
          m.e.operador,
        ),
      ),
    ).toBe("SIN_PERMISO");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(
        codigo(
          await pagar(
            m,
            { imputaciones: [{ comprobanteId: ajena, importe: "100.00" }] },
            m.e.administrador,
          ),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      // Pagar la propia sí; un pago de dos facturas con una ajena, no (y no queda la propia a medias).
      expect(
        codigo(
          await pagar(
            m,
            {
              imputaciones: [
                { comprobanteId: propia, importe: "100.00" },
                { comprobanteId: ajena, importe: "100.00" },
              ],
              medios: [{ medio: "TRANSFERENCIA", importe: "200.00" }],
            },
            m.e.administrador,
          ),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      // Un pago sin facturas (todo a favor, «sin sucursal») solo lo hace quien alcanza TODAS.
      expect(
        codigo(await pagar(m, { medios: [{ medio: "QR", importe: "50.00" }] }, m.e.administrador)),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      await nada(m);
      expect(
        valorDe(
          await pagar(
            m,
            {
              medios: [{ medio: "QR", importe: "100.00" }],
              imputaciones: [{ comprobanteId: propia, importe: "100.00" }],
            },
            m.e.administrador,
          ),
        ).yaExistia,
      ).toBe(false);
    } finally {
      c.alcances.delete(persona);
    }
  });

  it("CONVIVENCIA: una factura con un pago a cuenta imputado no se paga completa con declararPago, y una ya pagada así no recibe imputaciones (todo a crédito si no se pidió)", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const completo = (id: string) =>
      c.casos.declararPago(m.e.gerente, {
        clave: nuevoId(),
        comprobanteId: id,
        fechaDePago: "2026-10-11",
        medio: "TRANSFERENCIA",
      });
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
        imputaciones: [{ comprobanteId: f, importe: "100.00" }],
      }),
    );
    const bloqueada = await completo(f);
    expect(codigo(bloqueada)).toBe("COMPROBANTE_CON_PAGO_A_CUENTA");
    expect(bloqueada).toEqual({
      ok: false,
      error: { error: "COMPROBANTE_CON_PAGO_A_CUENTA", pagoId: r.pagoId },
    });
    // Una factura pagada completa por declararPago: imputarle un pago a cuenta se rechaza; sin imputar, todo va a crédito.
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    const completa = valorDe(await completo(g));
    const rechazo = await pagar(m, { imputaciones: [{ comprobanteId: g, importe: "100.00" }] });
    expect(rechazo).toEqual({
      ok: false,
      error: { error: "COMPROBANTE_YA_PAGADO", pagoId: completa.pagoId },
    });
    expect((await pagar(m, { medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }] })).ok).toBe(
      true,
    );
  });

  it("CONVIVENCIA: un gasto con un pago a cuenta imputado no se anula (COMPROBANTE_CON_PAGOS con el id del pago) y sí después de anular ese pago; sin pagos los códigos no cambian", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const libre = await gastoDe(c, m, "1000.00", "1210.00");
    const r = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "100.00" }],
        imputaciones: [{ comprobanteId: f, importe: "100.00" }],
      }),
    );
    const anular = (id: string) =>
      c.casos.anularGasto(m.e.gerente, { comprobanteId: id, motivo: "Se cargó mal" });
    expect(await anular(f)).toEqual({
      ok: false,
      error: { error: "COMPROBANTE_CON_PAGOS", pagoId: r.pagoId },
    });
    expect(
      (
        await c.filas<{ estado: string }>(
          "select estado from comprobante_de_proveedor where id = $1",
          [f],
        )
      )[0]?.estado,
    ).toBe("REGISTRADO");
    // Sin pagos, el caso de antes: se anula y repetirlo es COMPROBANTE_ANULADO.
    expect(await anular(libre)).toEqual({ ok: true, valor: { anulada: true } });
    expect(await anular(libre)).toEqual({ ok: false, error: "COMPROBANTE_ANULADO" });
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: r.pagoId,
        motivo: "Se pagó mal",
      }),
    );
    expect(await anular(f)).toEqual({ ok: true, valor: { anulada: true } });
  });

  it("LIBRO: aPagar − aFavor es el saldo tras cada operación y la suma por centro de costo es exactamente el saldo", async () => {
    const m = await armarMundo(c);
    const verificar = async () => {
      const [{ a, d }] = (await c.filas<{ a: string; d: string }>(
        `select coalesce(sum(importe) filter (where importe > 0), 0)::text as a, coalesce(sum(importe) filter (where importe < 0), 0)::text as d
           from asiento_de_saldo where parte_id = $1 and sentido = 'A_PAGAR'`,
        [m.proveedor],
      )) as [{ a: string; d: string }];
      const saldo = await l.saldo(m);
      expect((Number(a) + Number(d)).toFixed(2)).toBe(saldo);
      const [{ t }] = (await c.filas<{ t: string }>(
        "select coalesce(sum(saldo), 0)::text as t from saldo_de_parte_por_centro_de_costo where parte_id = $1 and sentido = 'A_PAGAR'",
        [m.proveedor],
      )) as [{ t: string }];
      expect(Number(t).toFixed(2)).toBe(saldo);
    };
    const f = await gastoDe(c, m, "10000.00", "12100.00", {
      imputaciones: [
        { sucursalId: m.e.sucursal, porcentaje: "70" },
        { sucursalId: m.e.otraSucursal, porcentaje: "30" },
      ],
    });
    await verificar();
    valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "3333.33" }],
        imputaciones: [{ comprobanteId: f, importe: "3333.33" }],
        retenciones: [retencion({ importe: "0.01" })],
      }),
    );
    await verificar();
    valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "10000.00" }],
        imputaciones: [{ comprobanteId: f, importe: "10000.00" }],
      }),
    );
    await verificar();
    expect(await l.saldo(m)).toBe("-1233.34");
  });

  it("IDENTIDAD: cancelado = lo transferido + Σ retenciones = Σ imputado + excedente, sin perder un centavo, con [A, B], retenciones imputadas a las dos facturas, excedente y anticipo", async () => {
    const m = await armarMundo(c);
    const identidad = async (pagoId: string) => {
      const [fila] = await c.filas<{
        cancelado: string;
        asentado: string;
        imputado: string;
        abierto: string;
      }>(
        `select (p.importe + coalesce((select sum(r.importe) from retencion_de_pago r where r.pago_id = p.id and r.anula_a is null), 0))::text as cancelado,
                (select coalesce(sum(-a.importe), 0) from asiento_de_saldo a where a.origen_id = p.id and a.origen_tipo = 'compras.pago_a_proveedor' and a.naturaleza = 'ORIGINAL')::text as asentado,
                (select coalesce(sum(s.importe_imputado), 0) from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
                  where a.origen_id = p.id and a.origen_tipo = 'compras.pago_a_proveedor' and a.naturaleza = 'ORIGINAL')::text as imputado,
                (select coalesce(sum(s.tope - s.importe_imputado), 0) from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id and s.empresa_id = a.empresa_id
                  where a.origen_id = p.id and a.origen_tipo = 'compras.pago_a_proveedor' and a.naturaleza = 'ORIGINAL')::text as abierto
           from pago_a_proveedor p where p.id = $1`,
        [pagoId],
      );
      expect(fila?.asentado).toBe(fila?.cancelado);
      expect((Number(fila?.imputado) + Number(fila?.abierto)).toFixed(2)).toBe(fila?.cancelado);
      return fila as { cancelado: string; imputado: string; abierto: string };
    };
    const a = await gastoDe(c, m, "1000.00", "1210.00");
    const b = await gastoDe(c, m, "2000.00", "2420.00", {
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    // [A, B] con retenciones que se imputan a las dos facturas (la primera retención cubre el final de A y el principio de B).
    const dos = valorDe(
      await pagar(m, {
        medios: [{ medio: "TRANSFERENCIA", importe: "1000.01" }],
        imputaciones: [
          { comprobanteId: a, importe: "1210.00" },
          { comprobanteId: b, importe: "2000.00" },
        ],
        retenciones: [
          retencion({ importe: "333.33" }),
          retencion({ tipo: "IVA", importe: "1876.66" }),
        ],
      }),
    );
    expect(await identidad(dos.pagoId)).toMatchObject({
      cancelado: "3210.00",
      imputado: "3210.00",
      abierto: "0.00",
    });
    // Con excedente a favor.
    const g = await gastoDe(c, m, "1000.00", "1210.00");
    const conExcedente = valorDe(
      await pagar(m, {
        medios: [{ medio: "QR", importe: "1000.00" }],
        imputaciones: [{ comprobanteId: g, importe: "1210.00" }],
        retenciones: [retencion({ importe: "500.00" })],
      }),
    );
    expect(await identidad(conExcedente.pagoId)).toMatchObject({
      cancelado: "1500.00",
      imputado: "1210.00",
      abierto: "290.00",
    });
    // Anticipo con retenciones abiertas.
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      retenciones: [retencion({ importe: "7.77" })],
    });
    void _i;
    const ant = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    expect(await identidad(ant.pagoId)).toMatchObject({
      cancelado: "1007.77",
      imputado: "0.00",
      abierto: "1007.77",
    });
    // Las retenciones superan lo imputable: lo que sobra queda abierto en la retención.
    const h = await gastoDe(c, m, "100.00", "121.00");
    const sobra = valorDe(
      await pagar(m, {
        medios: [{ medio: "QR", importe: "10.00" }],
        imputaciones: [{ comprobanteId: h, importe: "121.00" }],
        retenciones: [retencion({ importe: "500.00" })],
      }),
    );
    expect(await identidad(sobra.pagoId)).toMatchObject({
      cancelado: "510.00",
      imputado: "121.00",
      abierto: "389.00",
    });
  });
});
