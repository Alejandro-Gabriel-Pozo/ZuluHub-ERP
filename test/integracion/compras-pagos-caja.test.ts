import { conteoDe } from "./caja-cierre-del-dia-apoyo";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { codigoDe } from "./concurrencia-apoyo";
import { RONDAS, nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * E9-T10b: el pago en efectivo que SACA la plata de la caja abierta, en la misma transacción del pago (DEC-0316). Con la caja sin sesión abierta el pago no se
 * declara y se puede pagar por otro medio; repetir el pago no saca la plata dos veces; dos pagos a la vez de la misma factura sacan una sola vez; anular el
 * pago devuelve la plata con un registro nuevo y solo si la caja sigue abierta.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("compras: pago en efectivo desde la caja", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string =>
    !r.ok && typeof r.error === "object" && r.error !== null && "error" in r.error
      ? String(r.error.error)
      : codigoDe(r);

  /** Una compra N2 con su factura (total 2420,00) y una caja de su sucursal con la sesión abierta y 10000,00 de fondo. */
  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    valorDe(
      await c.casos.configurarCompras(e.gerente, { nivel: "CON_COMPROBANTE", versionEsperada: 1 }),
    );
    const deposito = await c.deposito(e);
    const { producto } = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const r = valorDe(
      await c.casos.registrarCompraConFactura(e.operador, {
        clave: nuevoId(),
        sucursalId: e.sucursal,
        proveedorId: proveedor,
        depositoId: deposito,
        renglones: [
          {
            productoId: producto,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "2",
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1000",
          },
        ],
        factura: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-10",
          lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
          totalSegunFactura: "2420.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    );
    const caja = await c.cajaAbierta(e, "10000.00");
    return { e, caja, comprobanteId: r.comprobanteId as string, recepcionId: r.recepcionId };
  };
  const salida = (cajaId: string) => ({ cajaId, motivo: "Pago de la factura en efectivo" });
  const pedido = (
    m: { comprobanteId: string },
    cajaId: string | null,
    extra: Record<string, unknown> = {},
  ) => ({
    clave: nuevoId(),
    comprobanteId: m.comprobanteId,
    fechaDePago: "2026-10-11",
    medio: "EFECTIVO",
    ...(cajaId === null ? {} : { salidaDeCaja: salida(cajaId) }),
    ...extra,
  });
  const esperado = async (sesionId: string) =>
    (
      await c.filas<{ t: string }>(
        "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
        [sesionId],
      )
    )[0]?.t;
  const movimientos = (sesionId: string) =>
    c.contar("select count(*) as n from movimiento_caja where sesion_id = $1", [sesionId]);
  const pagos = (comprobanteId: string) =>
    c.contar("select count(*) as n from pago_de_comprobante where comprobante_id = $1", [
      comprobanteId,
    ]);

  it("el pago en efectivo con salida de caja descuenta la caja con un egreso de efectivo y deja quién, cuándo y de dónde", async () => {
    const m = await armar();
    const r = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    expect(r.yaExistia).toBe(false);
    expect(await esperado(m.caja.sesionId)).toBe("7580.00");
    const [egreso] = await c.filas<Record<string, unknown>>(
      `select clase, importe::text as importe, motivo, registrado_por, clave_idempotencia, anula_a
         from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'`,
      [m.caja.sesionId],
    );
    expect(egreso).toEqual({
      clase: "EGRESO_MANUAL",
      importe: "-2420.00",
      motivo: "Pago de la factura en efectivo",
      registrado_por: m.e.gerente.personaId,
      clave_idempotencia: `egreso_pago_a_proveedor_${r.pagoId}`,
      anula_a: null,
    });
    expect((await c.auditoria(m.e.empresa, "PAGO_DECLARADO")).at(-1)).toMatchObject({
      entidad_id: r.pagoId,
      despues: expect.objectContaining({ salidaDeCajaId: m.caja.cajaId }) as unknown,
    });
  });

  it("I5: repetir el mismo pago (misma clave) no saca la plata dos veces; con otro motivo es CLAVE_REUTILIZADA", async () => {
    const m = await armar();
    const p = pedido(m, m.caja.cajaId);
    const primero = valorDe(await c.casos.declararPago(m.e.gerente, p));
    expect(valorDe(await c.casos.declararPago(m.e.administrador, p))).toEqual({
      pagoId: primero.pagoId,
      yaExistia: true,
    });
    expect(await movimientos(m.caja.sesionId)).toBe(2);
    expect(await esperado(m.caja.sesionId)).toBe("7580.00");
    expect(
      await c.casos.declararPago(m.e.gerente, {
        ...p,
        salidaDeCaja: { cajaId: m.caja.cajaId, motivo: "Otro motivo" },
      }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await movimientos(m.caja.sesionId)).toBe(2);
  });

  it("C8: dos pagos en efectivo a la vez de la misma factura: un pago y un solo egreso", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      c.armarBarrera(2);
      try {
        const resultados = await Promise.all([
          c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)),
          c.casos.declararPago(m.e.administrador, pedido(m, m.caja.cajaId)),
        ]);
        expect(resultados.filter((r) => r.ok)).toHaveLength(1);
        for (const r of resultados.filter((x) => !x.ok)) {
          expect(["COMPROBANTE_YA_PAGADO", "ConcurrenciaAgotada"]).toContain(codigo(r));
        }
      } finally {
        c.soltarBarrera();
      }
      expect(await pagos(m.comprobanteId)).toBe(1);
      expect(await movimientos(m.caja.sesionId)).toBe(2);
    }
  });

  it("CAJA BAJO CERO (DEC-CAJ-169): pagar 2420 con 1000 en la caja avisa sin escribir nada; confirmando registra una sola vez, aunque se repita, y deja constancia", async () => {
    const m = await armar();
    const corta = await c.cajaAbierta(m.e, "1000.00");
    const antes = await c.contar("select count(*) as n from movimiento_caja");
    const auditoriaAntes = (await c.auditoria(m.e.empresa, "PAGO_DECLARADO")).length;
    const unico = pedido(m, corta.cajaId);
    expect(await c.casos.declararPago(m.e.gerente, unico)).toEqual({
      ok: false,
      error: {
        codigo: "CONTROL_REQUIERE_CONFIRMACION",
        control: "caja.efectivo_negativo",
        parametros: { saldo: "-1420.00" },
      },
    });
    expect(await pagos(m.comprobanteId)).toBe(0);
    expect(await c.contar("select count(*) as n from movimiento_caja")).toBe(antes);
    expect(await esperado(corta.sesionId)).toBe("1000.00");
    expect((await c.auditoria(m.e.empresa, "PAGO_DECLARADO")).length).toBe(auditoriaAntes);
    // «Registrar igual»: la misma clave, confirmada, y dos veces a la vez.
    const confirmado = { ...unico, confirmaciones: ["caja.efectivo_negativo"] };
    await Promise.all([
      c.casos.declararPago(m.e.gerente, confirmado),
      c.casos.declararPago(m.e.gerente, confirmado),
    ]);
    valorDe(await c.casos.declararPago(m.e.gerente, confirmado));
    expect(await pagos(m.comprobanteId)).toBe(1);
    expect(await esperado(corta.sesionId)).toBe("-1420.00");
    expect((await c.auditoria(m.e.empresa, "PAGO_DECLARADO")).length).toBe(auditoriaAntes + 1);
  });

  it("CONCURRENCIA: un pago a proveedor en efectivo y una salida de dinero a la vez que juntos superan el efectivo: pasa uno solo y la caja no queda en negativo", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const m = await armar();
      const sola = await c.cajaAbierta(m.e, "3000.00");
      const efectivo = (
        await c.filas<{ id: string }>(
          "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
          [m.e.empresa],
        )
      )[0]?.id as string;
      const [pago, sal] = await Promise.all([
        c.casos.declararPago(m.e.gerente, pedido(m, sola.cajaId)),
        c.cajaCasos.registrarSalidaDeDinero(m.e.gerente, {
          claveDeIdempotencia: nuevoId(),
          cajaId: sola.cajaId,
          medioDePagoId: efectivo,
          cuentaDeCobroId: null,
          categoria: "PROPINA_ENTREGADA",
          importe: { moneda: "ARS", monto: "2420.00" },
          motivo: "Propina",
          tercero: { nombre: "Pérez" },
        }),
      ]);
      expect([pago.ok, sal.ok].filter(Boolean), `ronda ${ronda}`).toHaveLength(1);
      expect(await esperado(sola.sesionId)).toBe("580.00");
      expect(await pagos(m.comprobanteId)).toBe(pago.ok ? 1 : 0);
    }
  });

  const cajaSinSesion = async (e: Pick<EscenarioDeCompras, "empresa" | "sucursal">) =>
    (
      await c.filas<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Sin abrir') returning id",
        [e.empresa, e.sucursal],
      )
    )[0]?.id as string;

  it("con la caja sin sesión abierta el pago NO se declara (SIN_SESION_ABIERTA) y se puede pagar por otro medio", async () => {
    const m = await armar();
    const cerrada = await cajaSinSesion(m.e);
    const antes = await c.contar("select count(*) as n from movimiento_caja");
    expect(await c.casos.declararPago(m.e.gerente, pedido(m, cerrada))).toEqual({
      ok: false,
      error: "SIN_SESION_ABIERTA",
    });
    expect(await pagos(m.comprobanteId)).toBe(0);
    expect(await c.contar("select count(*) as n from movimiento_caja")).toBe(antes);
    expect((await c.auditoria(m.e.empresa, "PAGO_DECLARADO")).length).toBe(0);
    valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, null, { medio: "TRANSFERENCIA" })));
    expect(await pagos(m.comprobanteId)).toBe(1);
  });

  it("una caja en cierre tampoco deja sacar plata (CAJA_EN_CIERRE) y el pago no se declara", async () => {
    const m = await armar();
    valorDe(await c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: m.caja.sesionId }));
    const antes = await movimientos(m.caja.sesionId);
    expect(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId))).toEqual({
      ok: false,
      error: "CAJA_EN_CIERRE",
    });
    expect(await pagos(m.comprobanteId)).toBe(0);
    expect(await movimientos(m.caja.sesionId)).toBe(antes);
  });

  it("una caja de otra sucursal o inexistente se rechaza sin pagar", async () => {
    const m = await armar();
    const deOtra = (
      await c.filas<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Norte') returning id",
        [m.e.empresa, m.e.otraSucursal],
      )
    )[0]?.id as string;
    expect(await c.casos.declararPago(m.e.gerente, pedido(m, deOtra))).toEqual({
      ok: false,
      error: "CAJA_DE_OTRA_SUCURSAL",
    });
    expect(await c.casos.declararPago(m.e.gerente, pedido(m, nuevoId()))).toEqual({
      ok: false,
      error: "CAJA_NO_ENCONTRADA",
    });
    expect(await pagos(m.comprobanteId)).toBe(0);
  });

  it("la salida de caja solo vale con el medio efectivo y con una caja y un motivo bien escritos", async () => {
    const m = await armar();
    expect(
      await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId, { medio: "QR" })),
    ).toEqual({ ok: false, error: "SALIDA_DE_CAJA_SOLO_EN_EFECTIVO" });
    for (const mala of [
      { cajaId: "no-es-un-uuid", motivo: "Pago" },
      { cajaId: m.caja.cajaId, motivo: "" },
      { cajaId: m.caja.cajaId },
      "texto",
      [],
    ]) {
      expect(
        await c.casos.declararPago(m.e.gerente, pedido(m, null, { salidaDeCaja: mala })),
      ).toEqual({ ok: false, error: "SALIDA_DE_CAJA_INVALIDA" });
    }
    expect(await pagos(m.comprobanteId)).toBe(0);
    expect(await movimientos(m.caja.sesionId)).toBe(1);
  });

  it("el operador no paga ni saca plata de la caja (SIN_PERMISO)", async () => {
    const m = await armar();
    expect(await c.casos.declararPago(m.e.operador, pedido(m, m.caja.cajaId))).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await movimientos(m.caja.sesionId)).toBe(1);
  });

  it("LA BASE (0251): el egreso de un pago de factura VIGENTE no se anula por fuera; anulado desde Compras, la anulación pasa", async () => {
    const m = await armar();
    valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    const dueno = new pg.Client({ connectionString: c.propia.base.dueno });
    await dueno.connect();
    try {
      // Sin el disparador del alta (exige el contexto firmado): se prueba SOLO la regla diferida de 0251.
      await dueno.query("alter table movimiento_caja disable trigger movimiento_caja_alta");
      await expect(
        dueno.query(
          `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, cuenta_de_cobro_id, importe, motivo, anula_a, clave_idempotencia, huella, registrado_por, registrado_en)
           select empresa_id, sesion_id, 'ANULACION', medio_de_pago_id, cuenta_de_cobro_id, -importe, 'x', id, $2, $3, registrado_por, now()
             from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'`,
          [m.caja.sesionId, nuevoId(), "a".repeat(64)],
        ),
      ).rejects.toMatchObject({ constraint: "movimiento_caja_anulacion_de_pago_vigente" });
    } finally {
      await dueno.query("alter table movimiento_caja enable trigger movimiento_caja_alta");
      await dueno.end();
    }
    expect(await movimientos(m.caja.sesionId)).toBe(2);
  });

  it("anular el pago devuelve la plata con un registro nuevo de caja (el egreso queda), y anular otra vez no mueve nada", async () => {
    const m = await armar();
    const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    valorDe(
      await c.casos.anularPago(m.e.administrador, {
        pagoId: pago.pagoId,
        motivo: "Error de carga",
      }),
    );
    expect(await esperado(m.caja.sesionId)).toBe("10000.00");
    const [espejo] = await c.filas<Record<string, unknown>>(
      `select clase, importe::text as importe, motivo, registrado_por, (anula_a is not null) as anula
         from movimiento_caja where sesion_id = $1 and clase = 'ANULACION'`,
      [m.caja.sesionId],
    );
    expect(espejo).toEqual({
      clase: "ANULACION",
      importe: "2420.00",
      motivo: "Error de carga",
      registrado_por: m.e.administrador.personaId,
      anula: true,
    });
    expect(await movimientos(m.caja.sesionId)).toBe(3);
    expect(
      await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Otra vez" }),
    ).toEqual({ ok: false, error: "PAGO_YA_ANULADO" });
    expect(await movimientos(m.caja.sesionId)).toBe(3);
    // Se puede volver a pagar por la caja: el egreso nuevo es de otro pago.
    const otro = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    expect(otro.pagoId).not.toBe(pago.pagoId);
    expect(await esperado(m.caja.sesionId)).toBe("7580.00");
  });

  it("anular dos veces a la vez un pago pagado con la caja devuelve la plata una sola vez", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
      c.armarBarrera(2);
      try {
        const resultados = await Promise.all([
          c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Una" }),
          c.casos.anularPago(m.e.administrador, { pagoId: pago.pagoId, motivo: "Otra" }),
        ]);
        expect(resultados.filter((r) => r.ok)).toHaveLength(1);
        for (const r of resultados.filter((x) => !x.ok)) {
          expect(["PAGO_YA_ANULADO", "ConcurrenciaAgotada"]).toContain(codigo(r));
        }
      } finally {
        c.soltarBarrera();
      }
      expect(await esperado(m.caja.sesionId)).toBe("10000.00");
      expect(await movimientos(m.caja.sesionId)).toBe(3);
    }
  });

  it("con la caja ya en cierre el pago NO se anula (la plata no vuelve sola): queda vigente y sin registros nuevos", async () => {
    const m = await armar();
    const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    valorDe(await c.cajaCasos.iniciarCierre(m.e.gerente, { sesionId: m.caja.sesionId }));
    expect(
      await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Error de carga" }),
    ).toEqual({ ok: false, error: "EGRESO_DE_CAJA_NO_ANULABLE" });
    const [estado] = await c.filas<{ estado: string }>(
      "select estado from pago_de_comprobante where id = $1",
      [pago.pagoId],
    );
    expect(estado?.estado).toBe("VIGENTE");
    expect(await movimientos(m.caja.sesionId)).toBe(2);
    // Con la caja ya cerrada el motivo es propio: la pantalla dice cómo se corrige (DEC-COM-216).
    valorDe(
      await c.cajaCasos.cerrarSesion(m.e.gerente, {
        sesionId: m.caja.sesionId,
        conteo: conteoDe("9000.00"),
        otros: [],
        conformeGeneral: false,
        observacion: "No sé de dónde sale",
      }),
    );
    expect(
      await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Error de carga" }),
    ).toMatchObject({
      ok: false,
      error: { error: "DEVOLUCION_EN_CAJA", porque: "CAJA_CERRADA_PARA_ANULAR" },
    });
    expect(await movimientos(m.caja.sesionId)).toBe(2);
  });

  it("A-116: con la caja cerrada, anular el pago mete la plata en la caja abierta elegida, una sola vez aunque llegue dos veces a la vez", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
      valorDe(
        await c.cajaCasos.cerrarSesion(m.e.gerente, {
          sesionId: m.caja.sesionId,
          conteo: conteoDe("7580.00"),
          otros: [],
          conformeGeneral: false,
          observacion: null,
        }),
      );
      const hoy = await c.cajaAbierta(m.e, "1000.00");
      const anular = (quien: typeof m.e.gerente) =>
        c.casos.anularPago(quien, {
          pagoId: pago.pagoId,
          motivo: "Error de carga",
          devolverEnCajaId: hoy.cajaId,
        });
      // Sin elegir caja no se anula nada.
      expect(
        await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Error" }),
      ).toMatchObject({
        ok: false,
        error: { error: "DEVOLUCION_EN_CAJA", porque: "CAJA_CERRADA_PARA_ANULAR" },
      });
      // La caja elegida ya no sirve (es la cerrada): no anula, dice por qué y vuelve a dar sucursal e importe.
      expect(
        await c.casos.anularPago(m.e.gerente, {
          pagoId: pago.pagoId,
          motivo: "Error",
          devolverEnCajaId: m.caja.cajaId === hoy.cajaId ? nuevoId() : m.caja.cajaId,
        }),
      ).toMatchObject({ ok: false, error: { error: "DEVOLUCION_EN_CAJA", efectivo: "2420.00" } });
      c.armarBarrera(2);
      try {
        const rs = await Promise.all([anular(m.e.gerente), anular(m.e.administrador)]);
        expect(rs.filter((r) => r.ok)).toHaveLength(1);
      } finally {
        c.soltarBarrera();
      }
      expect(await esperado(hoy.sesionId)).toBe("3420.00");
      expect(await movimientos(hoy.sesionId)).toBe(2);
      // La caja cerrada no se toca.
      expect(await movimientos(m.caja.sesionId)).toBe(2);
      const [estado] = await c.filas<{ estado: string }>(
        "select estado from pago_de_comprobante where id = $1",
        [pago.pagoId],
      );
      expect(estado?.estado).toBe("ANULADO");
    }
  });

  it("D5: anular una compra pagada en efectivo NO deja anulado el pago con el egreso vivo: falla y todo queda como estaba", async () => {
    const m = await armar();
    const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    expect(
      await c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Error" }),
    ).toEqual({
      ok: false,
      error: { error: "COMPROBANTE_YA_PAGADO", pagoId: pago.pagoId },
    });
    const [pagoFila] = await c.filas<{ estado: string }>(
      "select estado from pago_de_comprobante where id = $1",
      [pago.pagoId],
    );
    expect(pagoFila?.estado).toBe("VIGENTE");
    const [recepcion] = await c.filas<{ estado: string }>(
      "select estado from recepcion where id = $1",
      [m.recepcionId],
    );
    expect(recepcion?.estado).toBe("CONFIRMADA");
    expect(await esperado(m.caja.sesionId)).toBe("7580.00");
    expect(await movimientos(m.caja.sesionId)).toBe(2);
  });

  it("D5 flujo correcto: anular el pago (devuelve el efectivo) y después la compra; la caja queda como al principio", async () => {
    const m = await armar();
    const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    valorDe(await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Error" }));
    valorDe(
      await c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Error" }),
    );
    expect(await esperado(m.caja.sesionId)).toBe("10000.00");
  });

  it("D5 idempotencia: repetir anularCompra fallida (pago vigente) no escribe nada ni toca la caja", async () => {
    const m = await armar();
    valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    const antes = await movimientos(m.caja.sesionId);
    const auditoriaAntes = (await c.auditoria(m.e.empresa, "COMPRA_ANULADA")).length;
    for (let i = 0; i < 3; i++) {
      expect(
        codigo(
          await c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Otra" }),
        ),
      ).toBe("COMPROBANTE_YA_PAGADO");
    }
    expect(await movimientos(m.caja.sesionId)).toBe(antes);
    expect((await c.auditoria(m.e.empresa, "COMPRA_ANULADA")).length).toBe(auditoriaAntes);
  });

  it("D5 concurrencia: anular la compra y anular su pago a la vez; nunca queda la compra anulada con el pago vigente, y la caja vuelve una sola vez", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
      const [a, b] = await Promise.all([
        c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Compra" }),
        c.casos.anularPago(m.e.administrador, { pagoId: pago.pagoId, motivo: "Pago" }),
      ]);
      expect(b.ok).toBe(true);
      if (!a.ok) expect(["COMPROBANTE_YA_PAGADO", "ConcurrenciaAgotada"]).toContain(codigo(a));
      const [p] = await c.filas<{ estado: string }>(
        "select estado from pago_de_comprobante where id = $1",
        [pago.pagoId],
      );
      const [r] = await c.filas<{ estado: string }>("select estado from recepcion where id = $1", [
        m.recepcionId,
      ]);
      expect(!(r?.estado === "ANULADA" && p?.estado === "VIGENTE")).toBe(true);
      expect(p?.estado).toBe("ANULADO");
      expect(await esperado(m.caja.sesionId)).toBe("10000.00");
    }
  });

  it("D5 concurrencia: anular la compra y declarar su pago en efectivo a la vez; o queda la compra anulada sin pago ni egreso, o el pago y la compra en pie", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const m = await armar();
      const [a, b] = await Promise.all([
        c.casos.anularCompra(m.e.gerente, { recepcionId: m.recepcionId, motivo: "Compra" }),
        c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)),
      ]);
      const [r] = await c.filas<{ estado: string }>("select estado from recepcion where id = $1", [
        m.recepcionId,
      ]);
      const vigentes = await c.contar(
        "select count(*) as n from pago_de_comprobante where comprobante_id = $1 and estado = 'VIGENTE'",
        [m.comprobanteId],
      );
      if (a.ok) {
        expect(r?.estado).toBe("ANULADA");
        expect(vigentes).toBe(0);
        expect(b.ok).toBe(false);
        expect(await esperado(m.caja.sesionId)).toBe("10000.00");
      } else {
        expect(["COMPROBANTE_YA_PAGADO", "ConcurrenciaAgotada"]).toContain(codigo(a));
        expect(r?.estado).toBe("CONFIRMADA");
        expect(b.ok).toBe(true);
        expect(vigentes).toBe(1);
        expect(await esperado(m.caja.sesionId)).toBe("7580.00");
      }
    }
  });

  it("un pago sin salida de caja se anula sin tocar la caja", async () => {
    const m = await armar();
    const pago = valorDe(
      await c.casos.declararPago(m.e.gerente, pedido(m, null, { medio: "TRANSFERENCIA" })),
    );
    valorDe(await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Se pagó mal" }));
    expect(await movimientos(m.caja.sesionId)).toBe(1);
  });

  it("el efectivo siempre sale de una caja (dueño, 16/11, 3A): sin salida de caja el pago NO se declara y no queda ni pago, ni egreso, ni auditoría; con otro medio sigue sin pedirla", async () => {
    const m = await armar();
    const antes = await movimientos(m.caja.sesionId);
    const sinCaja = pedido(m, null);
    expect(await c.casos.declararPago(m.e.gerente, sinCaja)).toEqual({
      ok: false,
      error: "SALIDA_DE_CAJA_INVALIDA",
    });
    expect(await pagos(m.comprobanteId)).toBe(0);
    expect(await movimientos(m.caja.sesionId)).toBe(antes);
    expect((await c.auditoria(m.e.empresa, "PAGO_DECLARADO")).length).toBe(0);
    // Con la caja abierta funciona, y otro medio no cambia.
    valorDe(await c.casos.declararPago(m.e.gerente, pedido(m, m.caja.cajaId)));
    expect(await pagos(m.comprobanteId)).toBe(1);
    expect(await movimientos(m.caja.sesionId)).toBe(antes + 1);
  });
});
