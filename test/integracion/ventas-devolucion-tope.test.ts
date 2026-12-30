import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearManejadorDeAplicarNotaDeCredito } from "../../src/composicion/notas-de-credito-a-cuenta";
import { armarPiezasDeNotasEnTx } from "../../src/composicion/piezas-de-notas";
import type { Conexiones, TxDeApp } from "../../src/composicion/conexiones";
import { imputarEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { ajustarPerilla } from "./marcas-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import { cuentaConLinea, montarVentas, nuevoId, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

/**
 * «La misma plata no vuelve al cliente dos veces, y el cliente nunca se queda sin lo suyo» (dueño, 28/12/2026). Ticket de $1.000 cobrado en la caja y facturado, con la guarda, los casos de uso y el trabajo que
 * aplica la nota REALES: tope = cobrado − devuelto − puesto a favor, en los dos órdenes (primero la devolución o primero la nota), a la vez y repetido. Previene: que salga más plata que la cobrada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("ventas: tope de lo que se puede devolver de un ticket", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeFacturacionDeTickets;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      facturacion: true,
      cuentaCorriente: true,
      conexiones: 16,
      ajustarTx: (tx) => ({ ...tx, ...armarPiezasDeNotasEnTx(tx.db) }),
    });
    e = await escenarioFacturable(m);
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  const ctx = () => ({ ...e.gerente, ahora: fiscal.reloj.ahora() });
  const pesos = (monto: string) => ({ moneda: "ARS" as const, monto });

  /** Una venta de $1.000 anotada a la cuenta de un cliente. */
  const ventaACuenta = async (deQuien?: string) => {
    const clienteId = deQuien ?? (await cliente());
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const ejemplarId = nuevoId();
    const t = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId,
        clienteId,
        totalEsperado: pesos("1000.00"),
      }),
    );
    return { clienteId, ticketId: t.ticketId, ejemplarId };
  };
  const cliente = async (): Promise<string> => {
    const clienteId = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [clienteId, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, clienteId],
    );
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [e.empresa, clienteId, claveNueva(), HUELLA, e.gerente.personaId],
    );
    return clienteId;
  };

  const facturarAntesDeCobrar = async (encendida: boolean) => {
    const [emp] = await m.filas<{ tenant_id: string }>(
      "select tenant_id from empresa where id = $1",
      [e.empresa],
    );
    await ajustarPerilla(
      m.dueno,
      String(emp?.tenant_id),
      "facturar_antes_de_cobrar",
      encendida ? "1" : "0",
      { empresa: e.empresa },
    );
  };

  const facturar = (ticketId: string) =>
    m.casos.emitirComprobanteDeTicket(ctx(), {
      ticketId,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      puntoDeVentaId: e.pv,
      clave: nuevaClaveDeFactura(),
      // La venta a cuenta tiene un cliente con documento: sin él se factura solo confirmándolo.
      sinElClientePropuesto: true,
    });

  /** El ticket de $1.000 cobrado en la caja y facturado, con sus acciones. */
  const ticket = async (conFactura = true) => {
    const venta = await ventaACuenta();
    const caja = await m.cajaAbierta(e);
    const efectivo = caja.medios.EFECTIVO as string;
    valorDe(
      await m.casos.cobrar(e.gerente, {
        claveIdempotencia: claveNueva(),
        ticketId: venta.ticketId,
        ejemplarId: venta.ejemplarId,
        cajaId: caja.cajaId,
        cobros: [{ medioDePagoId: efectivo, cuentaDeCobroId: null, importe: pesos("1000.00") }],
      }),
    );
    const [k] = await m.filas<{ id: string }>(
      "select id from cobranza_de_ticket where ticket_id = $1",
      [venta.ticketId],
    );
    const cobranzaId = k?.id as string;
    let facturaId = "";
    if (conFactura) {
      await facturarAntesDeCobrar(true);
      facturaId = valorDe(await facturar(venta.ticketId)).comprobanteId;
      await facturarAntesDeCobrar(false);
      await fiscal.autorizar(e, facturaId);
    }
    const devolver = (monto: string, sinNota = false, clave = claveNueva()) =>
      (sinNota ? m.caja.devolverDineroSinNotaDeCredito : m.caja.devolverDinero)(e.gerente, {
        claveDeIdempotencia: clave,
        cajaId: caja.cajaId,
        cobranzaId,
        motivo: "Producto en mal estado",
        lineas: [{ medioDePagoId: efectivo, cuentaDeCobroId: null, importe: pesos(monto) }],
      });
    /** La nota de crédito autorizada por ARCA, sin aplicar todavía a la cuenta. */
    const nota = async (monto: string) => {
      const id = await fiscal.notaDeCredito(e, facturaId, monto);
      await fiscal.autorizar(e, id);
      return id;
    };
    return { ...venta, cobranzaId, cajaId: caja.cajaId, devolver, nota };
  };

  /** El trabajo real que aplica la nota autorizada a la cuenta. */
  const aplicar = async (comprobanteId: string) => {
    const manejador = crearManejadorDeAplicarNotaDeCredito({
      transaccionesDeApp: () => m.entorno,
    } as unknown as Conexiones);
    const r = await manejador(
      { empresaId: e.empresa, datos: { comprobanteId } } as never,
      fiscal.reloj.ahora(),
    );
    expect(r).toMatchObject({ tipo: "HECHO" });
  };

  const aFavor = async (ticketId: string) =>
    (
      await m.filas<{ s: string }>(
        "select coalesce(sum(asignado), 0)::numeric(18,2)::text as s from nota_de_credito_aplicada_a_cuenta where ticket_id = $1",
        [ticketId],
      )
    )[0]?.s;
  const devuelto = async (cobranzaId: string) =>
    (
      await m.filas<{ s: string }>(
        `select coalesce(sum(d.importe), 0)::numeric(18,2)::text as s from movimiento_de_dinero d
          where d.devuelve_origen_id = $1 and not exists (select 1 from movimiento_caja a where a.anula_a = d.movimiento_id and a.clase = 'ANULACION')`,
        [cobranzaId],
      )
    )[0]?.s;
  const constancias = async (cobranzaId: string) =>
    m.contar("select count(*) as n from devolucion_sin_nota_de_credito where cobranza_id = $1", [
      cobranzaId,
    ]);
  const superaElTope = (importe: string, cobrado: string, ya: string, favor: string) => ({
    ok: false,
    error: {
      error: "DEVOLUCION_SUPERA_EL_TOPE",
      parametros: { importe, cobrado, devuelto: ya, afavor: favor },
    },
  });

  it.each([
    // [nota, puesto a favor al llegar la nota, lo que todavía se puede devolver]
    ["500.00", "0.00", "300.00"],
    ["1000.00", "300.00", "0.00"],
  ])(
    "devolver 700 sin nota y después una nota de %s: deja a favor %s y queda %s",
    async (monto, favor, queda) => {
      const t = await ticket();
      valorDe(await t.devolver("700.00", true));
      await aplicar(await t.nota(monto));
      expect(await aFavor(t.ticketId)).toBe(favor);
      const resto = queda === "0.00" ? "0.01" : "300.01";
      expect(await t.devolver(resto, true)).toEqual(
        superaElTope(queda, "1000.00", "700.00", favor),
      );
      expect(await devuelto(t.cobranzaId)).toBe("700.00");
    },
  );

  it("dos notas se suman: documentan lo devuelto y recién el resto queda a favor", async () => {
    const t = await ticket();
    valorDe(await t.devolver("700.00", true));
    await aplicar(await t.nota("500.00"));
    await aplicar(await t.nota("500.00"));
    expect(await aFavor(t.ticketId)).toBe("300.00");
  });

  it("la nota primero: lo que quedó a favor no se devuelve, ni con el permiso especial", async () => {
    const t = await ticket();
    await aplicar(await t.nota("600.00"));
    expect(await aFavor(t.ticketId)).toBe("600.00");
    expect(await t.devolver("400.01", true)).toEqual(
      superaElTope("400.00", "1000.00", "0.00", "600.00"),
    );
    valorDe(await t.devolver("400.00", true));
    expect(await t.devolver("0.01", true)).toEqual(
      superaElTope("0.00", "1000.00", "400.00", "600.00"),
    );
  });

  it("con una nota autorizada sin aplicar, la devolución la usa y no se marca «sin nota»", async () => {
    const t = await ticket();
    const nota = await t.nota("500.00");
    valorDe(await t.devolver("500.00", true));
    expect(await constancias(t.cobranzaId)).toBe(0);
    await aplicar(nota);
    expect(await aFavor(t.ticketId)).toBe("0.00");
  });

  /** La auditoría de la excepción: el reparto de cada pedido hecho con el permiso. */
  const repartos = async (cobranzaId: string) =>
    (
      await m.filas<{ despues: Record<string, unknown> }>(
        "select despues from auditoria_empresa where accion = 'DEVOLUCION_SIN_NOTA_DE_CREDITO' and despues->>'cobranzaId' = $1",
        [cobranzaId],
      )
    ).map((f) => [f.despues.importeTotal, f.despues.importeConNota, f.despues.importeSinNota]);

  it("lo que supera la nota pendiente exige el permiso: la nota cubre su parte y queda anotado cuánto fue sin nota", async () => {
    const t = await ticket();
    const nota = await t.nota("500.00");
    expect(await t.devolver("700.00")).toEqual(superaElTope("500.00", "1000.00", "0.00", "0.00"));
    expect(await devuelto(t.cobranzaId)).toBe("0.00");
    const clave = claveNueva();
    valorDe(await t.devolver("700.00", true, clave));
    expect(valorDe(await t.devolver("700.00", true, clave)).yaExistia).toBe(true);
    expect(await constancias(t.cobranzaId)).toBe(1);
    expect(await repartos(t.cobranzaId)).toEqual([["700.00", "500.00", "200.00"]]);
    await aplicar(nota);
    expect(await aFavor(t.ticketId)).toBe("0.00");
    expect(await t.devolver("300.01", true)).toEqual(
      superaElTope("300.00", "1000.00", "700.00", "0.00"),
    );
  });

  it("en el otro orden (la nota ya puso $500 a favor) no hay pendiente: lo que se devuelve va entero sin nota y con el tope", async () => {
    const t = await ticket();
    await aplicar(await t.nota("500.00"));
    expect(await t.devolver("700.00", true)).toEqual(
      superaElTope("500.00", "1000.00", "0.00", "500.00"),
    );
    valorDe(await t.devolver("500.00", true));
    expect(await repartos(t.cobranzaId)).toEqual([["500.00", "0.00", "500.00"]]);
  });

  it("IDEMPOTENCIA: el mismo pedido dos veces (doble clic) devuelve una sola vez", async () => {
    const t = await ticket();
    await aplicar(await t.nota("400.00"));
    const clave = claveNueva();
    const [a, b] = await Promise.all([
      t.devolver("600.00", true, clave),
      t.devolver("600.00", true, clave),
    ]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(valorDe(await t.devolver("600.00", true, clave)).yaExistia).toBe(true);
    expect(await devuelto(t.cobranzaId)).toBe("600.00");
  });

  it("CONCURRENCIA: dos cajas devolviendo a la vez no superan el tope", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const t = await ticket();
      await aplicar(await t.nota("400.00"));
      const salidas = await Promise.all([t.devolver("600.00", true), t.devolver("600.00", true)]);
      expect(salidas.filter((r) => r.ok)).toHaveLength(1);
      expect(await devuelto(t.cobranzaId)).toBe("600.00");
    }
  });

  it("CONCURRENCIA: la nota se aplica mientras otra persona devuelve: nunca sale más que lo cobrado", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const t = await ticket();
      const nota = await t.nota("1000.00");
      await Promise.all([aplicar(nota), t.devolver("1000.00", true)]);
      const total = Number(await devuelto(t.cobranzaId)) + Number(await aFavor(t.ticketId));
      expect(total).toBe(1000);
    }
  });

  it("anular una devolución después de la nota: se puede, el pendiente reaparece y se vuelve a devolver", async () => {
    const t = await ticket();
    const nota = await t.nota("1000.00");
    const hecha = valorDe(await t.devolver("1000.00"));
    await aplicar(nota);
    const anulacion = {
      claveDeIdempotencia: claveNueva(),
      devolucionId: hecha.devolucionId,
      motivo: "Transferencia rechazada",
    };
    valorDe(await m.caja.anularDevolucion(e.gerente, anulacion));
    expect(valorDe(await m.caja.anularDevolucion(e.gerente, anulacion)).yaExistia).toBe(true);
    valorDe(await t.devolver("1000.00"));
    expect(await devuelto(t.cobranzaId)).toBe("1000.00");
  });

  it("CONCURRENCIA: devolver mientras se usa el saldo a favor: lo usado sigue contando", async () => {
    const t = await ticket();
    await aplicar(await t.nota("600.00"));
    const otra = await ventaACuenta(t.clienteId);
    const [credito] = await m.filas<{ id: string }>(
      "select excedente_asiento_id as id from nota_de_credito_aplicada_a_cuenta where ticket_id = $1",
      [t.ticketId],
    );
    const [cargo] = await m.filas<{ id: string }>(
      "select id from asiento_de_saldo where origen_tipo = 'ventas.ticket' and origen_id = $1",
      [otra.ticketId],
    );
    const usar = () =>
      m.entorno.ejecutar({ contexto: e.gerente, reintentos: 5 }, async (tx) =>
        imputarEnTx(tx as unknown as TxDeApp, e.gerente, {
          saldanteId: credito?.id as string,
          repartos: [{ saldadoId: cargo?.id as string, importe: importeDesdeTexto(ARS, "600.00") }],
          clave: claveNueva(),
        }),
      );
    const [uso, devolucion] = await Promise.all([usar(), t.devolver("400.01", true)]);
    expect(uso.ok).toBe(true);
    expect(devolucion).toEqual(superaElTope("400.00", "1000.00", "0.00", "600.00"));
    expect((await t.devolver("400.00", true)).ok).toBe(true);
  });

  it("CONCURRENCIA: anular el ticket y anular su devolución a la vez no deja el ticket anulado con la plata sin devolver", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const t = await ticket(false);
      const hecha = valorDe(await t.devolver("1000.00"));
      await Promise.all([
        m.casos.anularTicket(e.gerente, {
          sucursalDeTrabajo: e.sucursal,
          claveIdempotencia: claveNueva(),
          ticketId: t.ticketId,
          ejemplarBaseId: t.ejemplarId,
          ejemplarNuevoId: nuevoId(),
          motivo: "Se cargó mal",
          cajaId: t.cajaId,
        }),
        m.caja.anularDevolucion(e.gerente, {
          claveDeIdempotencia: claveNueva(),
          devolucionId: hecha.devolucionId,
          motivo: "Transferencia rechazada",
        }),
      ]);
      const [fila] = await m.filas<{ estado: string }>("select estado from ticket where id = $1", [
        t.ticketId,
      ]);
      if (fila?.estado === "ANULADO") expect(await devuelto(t.cobranzaId)).toBe("1000.00");
    }
  });

  it("la auditoría de la nota dice qué devoluciones documentó", async () => {
    const t = await ticket();
    const hecha = valorDe(await t.devolver("700.00", true));
    const nota = await t.nota("1000.00");
    await aplicar(nota);
    const [fila] = await m.filas<{ despues: Record<string, unknown> }>(
      "select despues from auditoria_empresa where accion = 'cuenta_corriente.nota_de_credito_aplicada' and entidad_id = $1",
      [nota],
    );
    expect(fila?.despues).toMatchObject({
      cobranzaId: t.cobranzaId,
      devueltoEnCaja: "700.00",
      devolucionIds: [hecha.devolucionId],
    });
  });

  it.each([
    // Con nota parcial la factura sigue vigente: no se anula. Con la nota total se anula sin devolver caja, porque ya está a favor.
    ["600.00", false, "EMITIDO_O_COBRADO"],
    ["1000.00", true, "ANULADO"],
  ])(
    "anular el ticket no devuelve lo que ya quedó a favor (nota de %s)",
    async (monto, anula, queda) => {
      const t = await ticket();
      await aplicar(await t.nota(monto));
      const r = await m.casos.anularTicket(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: claveNueva(),
        ticketId: t.ticketId,
        ejemplarBaseId: t.ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Se cargó mal",
        cajaId: t.cajaId,
      });
      expect(r.ok).toBe(anula);
      const [fila] = await m.filas<{ estado: string }>("select estado from ticket where id = $1", [
        t.ticketId,
      ]);
      expect(fila?.estado === "ANULADO" ? "ANULADO" : "EMITIDO_O_COBRADO").toBe(queda);
      expect(await devuelto(t.cobranzaId)).toBe("0.00");
      expect(await aFavor(t.ticketId)).toBe(monto);
    },
  );

  it("con la nota aplicada antes de cobrar, la caja no cobra lo que la nota ya canceló", async () => {
    const venta = await ventaACuenta();
    await facturarAntesDeCobrar(true);
    const factura = valorDe(await facturar(venta.ticketId));
    await facturarAntesDeCobrar(false);
    await fiscal.autorizar(e, factura.comprobanteId);
    const nota = await fiscal.notaDeCredito(e, factura.comprobanteId, "1000.00");
    await fiscal.autorizar(e, nota);
    await aplicar(nota);
    const caja = await m.cajaAbierta(e);
    const cobro = await m.casos.cobrar(e.gerente, {
      claveIdempotencia: claveNueva(),
      ticketId: venta.ticketId,
      ejemplarId: venta.ejemplarId,
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: pesos("1000.00"),
        },
      ],
    });
    expect(cobro.ok).toBe(false);
  });
});
