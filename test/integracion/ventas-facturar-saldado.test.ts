import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { armarAnonimizacionDePartesEnTx } from "../../src/composicion/anonimizacion-de-partes";
import { armarLecturasDeLaVentaSaldada } from "../../src/composicion/saldado-de-ventas";
import {
  cobrarLaDeuda,
  previsualizarLaDeuda,
  type DependenciasDeCobrarDeudaWeb,
} from "../../src/composicion/cobrar-deuda-web";
import {
  anularLaCompensacion,
  compensarLasCuentas,
  type DependenciasDeCompensacionWeb,
} from "../../src/composicion/compensacion-web";
import {
  anularLaCobranzaACuenta,
  type DependenciasDeSaldoAFavorWeb,
} from "../../src/composicion/saldo-a-favor-web";
import type { TxDeApp } from "../../src/composicion/conexiones";
import {
  emitirDesdeTicket,
  ticketParaEmitir,
  type DependenciasDeFacturarTicketsWeb,
} from "../../src/composicion/facturar-tickets-web";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  crearCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
} from "../../src/composicion/cobranza-a-cuenta";
import {
  crearCompensacion,
  crearConsultasDeLaCompensacion,
} from "../../src/composicion/compensacion";
import { imputarEnTx, registrarAsientoEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { crearConsultasDeServicio } from "../../src/modulos/ventas/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import type { Transacciones } from "../../src/puertos/transacciones";
import {
  aplicarNotaDeCreditoEnTx,
  type TxDeNotaDeCredito,
} from "../../src/modulos/cuenta_corriente/publico";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { ajustarPerilla } from "./marcas-apoyo";
import { configuracionDePrueba } from "./interruptor-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevoId,
  valorDe,
  type MundoDeVentas,
} from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

/**
 * La venta a cuenta saldada desde la cuenta (dueño, 26/12/2026), con los casos de uso, el libro y la base reales y la perilla `facturar_antes_de_cobrar` APAGADA: saldada con plata o por compensación se
 * factura (sigue EMITIDO); con un pago parcial o solo con nota de crédito, no. Previene: facturar una deuda impaga, no poder facturar una venta ya pagada, y que anular el pago o la compensación se cuele
 * entre la pregunta y el comprobante.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const ars = (monto: string) => importeDesdeTexto(ARS, monto);

describe.skipIf(base === null)("ventas: facturar una venta a cuenta saldada", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeFacturacionDeTickets;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  let cobro: DependenciasDeCobrarDeudaWeb;
  let pago: DependenciasDeSaldoAFavorWeb;
  let compensacion: DependenciasDeCompensacionWeb;
  /**
   * Hay compensaciones hechas SIN factura, anteriores a exigirla (A-78): las pruebas que miran qué se puede facturar de ellas las arman con `false`. Las que prueban la exigencia la
   * ponen en `true`.
   */
  let exigirFactura = false;
  /** La empresa sin el módulo Facturación (para la compensación: no se le exige lo que no puede hacer). */
  let sinFacturacion = false;
  /** Una acción que a quien compensa le falta (un rol propio recortado). */
  let sinPermiso: string | null = null;
  let servicios: ReturnType<typeof crearConsultasDeServicio>;
  let transaccionesDeLaHoja: Transacciones<TxDeApp>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { facturacion: true, cuentaCorriente: true, conexiones: 16 });
    e = await escenarioFacturable(m);
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
    // El entorno de ventas no arma las lecturas de compras que nombran las facturas detrás de un cargo: acá no hay ninguna.
    const transacciones = {
      ejecutar: (
        opciones: Parameters<typeof m.entorno.ejecutar>[0],
        trabajo: (tx: TxDeApp) => Promise<unknown>,
      ) =>
        m.entorno.ejecutar(
          opciones,
          (tx) =>
            trabajo({
              ...tx,
              lecturasDeFacturasParaCargar: { numerosDe: () => Promise.resolve([]) },
              comprobantesDeProveedor: { obtener: () => Promise.resolve(null) },
              ...(exigirFactura
                ? {}
                : { ventasDeLaCompensacion: { primeraSinFactura: () => Promise.resolve(null) } }),
              ...(sinPermiso === null
                ? {}
                : {
                    autorizacion: {
                      ...tx.autorizacion,
                      delActor: async (
                        contexto: Parameters<typeof tx.autorizacion.delActor>[0],
                      ) => {
                        const actor = await tx.autorizacion.delActor(contexto);
                        return {
                          ...actor,
                          acciones: Object.keys(PERMISOS_DE_EMPRESA).filter(
                            (a) => a !== sinPermiso,
                          ),
                        };
                      },
                    },
                  }),
              ...(sinFacturacion
                ? {
                    autorizacion: {
                      ...tx.autorizacion,
                      delActor: async (
                        contexto: Parameters<typeof tx.autorizacion.delActor>[0],
                      ) => {
                        const actor = await tx.autorizacion.delActor(contexto);
                        const sin = (lista: readonly string[]) =>
                          lista.filter((x) => x !== "facturacion");
                        return {
                          ...actor,
                          modulosActivados: sin(actor.modulosActivados),
                          modulosHabilitados: sin(actor.modulosHabilitados),
                        };
                      },
                    },
                  }
                : {}),
            } as unknown as TxDeApp) as never,
        ),
    } as unknown as Transacciones<TxDeApp>;
    transaccionesDeLaHoja = transacciones;
    const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
    const respuesta = { registrar: () => undefined };
    const cobranza = () => crearCobranzaACuenta({ transacciones, reglas });
    cobro = {
      cobranza,
      lecturas: () => crearLecturasDeCobrarDeuda({ transacciones, reglas }),
      cajas: () => m.consultas,
      respuesta,
    };
    pago = { cobranza, respuesta } as unknown as DependenciasDeSaldoAFavorWeb;
    compensacion = {
      casos: () => crearCompensacion({ transacciones, reglas }),
      consultas: () => crearConsultasDeLaCompensacion({ transacciones, reglas }),
      respuesta,
    };
    servicios = crearConsultasDeServicio({
      transacciones: m.entorno,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    });
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  /** Un cliente con cuenta habilitada (y proveedor, para poder compensar). */
  const cliente = async (): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
    );
    for (const rol of ["CUSTOMER", "PROVEEDOR"]) {
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, $3, true)",
        [e.empresa, id, rol],
      );
    }
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [e.empresa, id, claveNueva(), HUELLA, e.gerente.personaId],
    );
    return id;
  };
  /** Una venta de $ 1000 cargada a la cuenta: queda EMITIDO. */
  const venta = async () => {
    const clienteId = await cliente();
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const t = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId: nuevoId(),
        clienteId,
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
      }),
    );
    return { clienteId, ticketId: t.ticketId };
  };

  const pagar = async (clienteId: string, monto: string): Promise<string> => {
    const caja = await m.cajaAbierta(e);
    const vista = await previsualizarLaDeuda(cobro, e.operador, { clienteId, monto });
    if (!vista.ok) throw new Error(`sin vista previa: ${JSON.stringify(vista.error)}`);
    const r = await cobrarLaDeuda(cobro, e.operador, {
      esperado: vista.dato.imputaciones.map((i) => ({
        cargoId: i.cargoId,
        monto: i.importe.monto,
      })),
      claveIdempotencia: claveNueva(),
      clienteId,
      cajaId: caja.cajaId,
      cobros: [{ medioDePagoId: caja.medios.EFECTIVO as string, cuentaDeCobroId: null, monto }],
    });
    if (!r.ok) throw new Error(`no se pudo cobrar: ${JSON.stringify(r.error)}`);
    return r.dato.ingresoId;
  };
  const anularPago = (ingresoId: string) =>
    anularLaCobranzaACuenta(pago, e.gerente, {
      claveIdempotencia: claveNueva(),
      ingresoId,
      motivo: "Se cobró por error",
    });

  const asiento = async (
    clienteId: string,
    sentido: "A_COBRAR" | "A_PAGAR",
    clase: string,
    monto: string,
  ): Promise<string> => {
    const r = await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) =>
      registrarAsientoEnTx(tx as unknown as TxDeApp, e.gerente, {
        parteId: clienteId,
        sentido,
        clase,
        importe: ars(monto),
        origen: { tipo: "pruebas.saldado", id: randomUUID(), orden: 1 },
        venceEl: null,
        clave: randomUUID(),
        hechoEn: e.gerente.ahora,
        distribucion: [{ centroDeCosto: e.sucursal, importe: ars(monto) }],
      }),
    );
    if (!r.ok) throw new Error(`no se pudo asentar: ${JSON.stringify(r.error)}`);
    return r.valor.asientoId;
  };
  const cargoDe = async (ticketId: string): Promise<string> =>
    (
      await m.filas<{ id: string }>(
        "select id from asiento_de_saldo where origen_tipo = 'ventas.ticket' and origen_id = $1 and naturaleza = 'ORIGINAL'",
        [ticketId],
      )
    )[0]?.id as string;
  const compensar = async (clienteId: string, ticketId: string, monto = "1000.00") => {
    const aPagar = await asiento(clienteId, "A_PAGAR", "CARGO_DE_FACTURA_DE_COMPRA", monto);
    const compensacionId = claveNueva();
    const r = await compensarLasCuentas(compensacion, e.gerente, {
      claveIdempotencia: compensacionId,
      parteId: clienteId,
      monto,
      referencia: null,
      aCobrar: [{ cargoId: await cargoDe(ticketId), monto }],
      aPagar: [{ cargoId: aPagar, monto }],
    });
    if (!r.ok) throw new Error(`no se pudo compensar: ${JSON.stringify(r.error)}`);
    return () =>
      anularLaCompensacion(compensacion, e.gerente, {
        claveIdempotencia: claveNueva(),
        parteId: clienteId,
        compensacionId,
        motivo: "Se cargó mal",
      });
  };
  const notaDeCredito = async (clienteId: string, ticketId: string) => {
    const nota = await asiento(clienteId, "A_COBRAR", "NOTA_DE_CREDITO_DE_VENTA", "-1000.00");
    const cargo = await cargoDe(ticketId);
    const r = await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) =>
      imputarEnTx(tx as unknown as TxDeApp, e.gerente, {
        saldanteId: nota,
        repartos: [{ saldadoId: cargo, importe: ars("1000.00") }],
        clave: randomUUID(),
      }),
    );
    if (!r.ok) throw new Error(`no se pudo imputar: ${JSON.stringify(r.error)}`);
  };

  const ctx = () => ({ ...e.gerente, ahora: fiscal.reloj.ahora() });
  const facturar = (ticketId: string, clave = nuevaClaveDeFactura()) =>
    m.casos.emitirComprobanteDeTicket(ctx(), {
      ticketId,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      puntoDeVentaId: e.pv,
      clave,
      // La venta tiene un cliente con documento: sin él se factura solo confirmándolo.
      sinElClientePropuesto: true,
    });
  const vigentes = (ticketId: string) =>
    m.contar("select count(*) as n from documento_de_ticket where ticket_id = $1 and vigente", [
      ticketId,
    ]);
  const pendientes = async () =>
    valorDe(await m.consultas.ticketsPendientesDeFacturar(ctx(), { limite: 50 })).tickets.map(
      (t) => t.ticketId,
    );
  /** Venta a cuenta impaga con la perilla apagada: el gerente la puede facturar desde la ficha, pero no está en «Pendientes» hasta que se intenta. */
  const impagaFacturable = async (ticketId: string) => {
    expect(valorDe(await m.consultas.fichaDeTicket(ctx(), { ticketId })).pendienteDeFacturar).toBe(
      true,
    );
    expect((await m.consultas.ticketParaFacturar(ctx(), { ticketId })).ok).toBe(true);
    expect(await pendientes()).not.toContain(ticketId);
  };
  const ofrecida = async (ticketId: string) => {
    const ficha = valorDe(await m.consultas.fichaDeTicket(ctx(), { ticketId }));
    const paraFacturar = await m.consultas.ticketParaFacturar(ctx(), { ticketId });
    const lista = (await pendientes()).includes(ticketId);
    // Las tres lecturas dicen lo mismo que la emisión.
    expect([paraFacturar.ok, lista]).toEqual([
      ficha.pendienteDeFacturar,
      ficha.pendienteDeFacturar,
    ]);
    return ficha.pendienteDeFacturar;
  };
  const delDia = async (ticketId: string) =>
    valorDe(await m.consultas.fichaDelTicketDelDia(ctx(), { ticketId }));
  const estado = async (ticketId: string) =>
    (await m.filas<{ estado: string }>("select estado from ticket where id = $1", [ticketId]))[0]
      ?.estado;

  it("con un pago parcial sigue impaga (la factura solo quien tiene el permiso); al completar el pago se factura, sigue EMITIDO y la misma clave no factura dos veces", async () => {
    const { clienteId, ticketId } = await venta();
    await pagar(clienteId, "999.99");
    await impagaFacturable(ticketId);
    expect((await delDia(ticketId)).saldado).toBeUndefined();

    await pagar(clienteId, "0.01");
    expect(await ofrecida(ticketId)).toBe(true);
    expect((await delDia(ticketId)).saldado).toEqual({
      cobrado: { moneda: "ARS", monto: "1000.00" },
      notaDeCredito: { moneda: "ARS", monto: "0.00" },
      compensado: { moneda: "ARS", monto: "0.00" },
    });
    const clave = nuevaClaveDeFactura();
    const primera = valorDe(await facturar(ticketId, clave));
    const segunda = valorDe(await facturar(ticketId, clave));
    expect(segunda).toMatchObject({ comprobanteId: primera.comprobanteId, yaExistia: true });
    expect(await vigentes(ticketId)).toBe(1);
    expect(await estado(ticketId)).toBe("EMITIDO");
    expect(await pendientes()).not.toContain(ticketId);
  });

  it("la venta a cuenta propone su cliente: sacarlo sin confirmar no escribe nada y, confirmado, queda quién en la auditoría", async () => {
    const v = await venta();
    await pagar(v.clienteId, "1000.00");
    const sinConfirmar = await m.casos.emitirComprobanteDeTicket(ctx(), {
      ticketId: v.ticketId,
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
      puntoDeVentaId: e.pv,
      clave: nuevaClaveDeFactura(),
    });
    expect(sinConfirmar.ok).toBe(false);
    expect(await vigentes(v.ticketId)).toBe(0);
    valorDe(await facturar(v.ticketId));
    const auditado = await m.filas<{ actor_persona_id: string; despues: unknown }>(
      "select actor_persona_id, despues from auditoria_empresa where empresa_id = $1 and accion = 'DOCUMENTO_DE_TICKET_CREADO' and despues->>'ticketId' = $2",
      [e.empresa, v.ticketId],
    );
    expect(auditado).toHaveLength(1);
    expect(auditado[0]?.despues).toHaveProperty("sinElClientePropuesto", v.clienteId);
  });

  it("saldada por compensación se factura y no es plata; anulada la compensación, deja de ofrecerse", async () => {
    const { clienteId, ticketId } = await venta();
    const anular = await compensar(clienteId, ticketId);
    expect(await ofrecida(ticketId)).toBe(true);
    expect((await delDia(ticketId)).saldado).toMatchObject({
      cobrado: { monto: "0.00" },
      compensado: { monto: "1000.00" },
    });
    expect((await anular()).ok).toBe(true);
    // Vuelve a deber: es otra vez una venta a cuenta impaga.
    await impagaFacturable(ticketId);
    expect((await delDia(ticketId)).saldado).toBeUndefined();
  });

  it("saldada solo con nota de crédito se rotula y no se factura", async () => {
    const { clienteId, ticketId } = await venta();
    await notaDeCredito(clienteId, ticketId);
    expect(await ofrecida(ticketId)).toBe(false);
    expect((await delDia(ticketId)).saldado).toMatchObject({
      notaDeCredito: { monto: "1000.00" },
    });
    expect(await facturar(ticketId)).toEqual({ ok: false, error: "TICKET_NO_FACTURABLE" });
    expect(await vigentes(ticketId)).toBe(0);
  });

  it("otra empresa no factura la venta saldada ni lee su saldado", async () => {
    const otra = await escenarioFacturable(m);
    const { clienteId, ticketId } = await venta();
    await pagar(clienteId, "1000.00");
    const r = await m.casos.emitirComprobanteDeTicket(
      { ...otra.gerente, ahora: fiscal.reloj.ahora() },
      {
        ticketId,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        puntoDeVentaId: otra.pv,
        clave: nuevaClaveDeFactura(),
      },
    );
    expect(r).toEqual({ ok: false, error: "TICKET_NO_ENCONTRADO" });
    const leido = await m.entorno.ejecutar({ contexto: otra.gerente }, async (tx) => ({
      ok: true as const,
      valor: await (tx as unknown as TxDeApp).saldadoDeVentas.deLosTickets(
        empresaId(otra.empresa),
        [ticketId],
      ),
    }));
    expect(valorDe(leido).size).toBe(0);
    expect(await vigentes(ticketId)).toBe(0);
  });

  it("la emisión toma el cargo: mientras otra transacción lo tiene, espera y decide con lo que quedó", async () => {
    const { clienteId, ticketId } = await venta();
    await pagar(clienteId, "1000.00");
    const cargo = await cargoDe(ticketId);
    const ocupante = new pg.Client({ connectionString: m.propia.base.dueno });
    await ocupante.connect();
    try {
      await ocupante.query("begin");
      await ocupante.query("select 1 from saldo_de_asiento where asiento_id = $1 for update", [
        cargo,
      ]);
      let termino = false;
      const emision = facturar(ticketId).then((r) => {
        termino = true;
        return r;
      });
      await new Promise((resolver) => setTimeout(resolver, 1_500));
      expect(termino).toBe(false);
      await ocupante.query("commit");
      expect((await emision).ok).toBe(true);
    } finally {
      await ocupante.end();
    }
    expect(await vigentes(ticketId)).toBe(1);
  });

  it.each([
    [
      "el pago",
      async (clienteId: string) => {
        const ingresoId = await pagar(clienteId, "1000.00");
        return () => anularPago(ingresoId);
      },
    ],
    ["la compensación", (clienteId: string, ticketId: string) => compensar(clienteId, ticketId)],
  ])(
    "emitir y anular %s a la vez: anular siempre se hace y la factura sale solo si llegó antes",
    async (_, saldar) => {
      for (let ronda = 0; ronda < 4; ronda++) {
        const { clienteId, ticketId } = await venta();
        const anular = await saldar(clienteId, ticketId);
        m.armarBarrera(2);
        const [emision, anulacion] = await Promise.all([facturar(ticketId), anular()]).finally(
          m.soltarBarrera,
        );
        expect(anulacion.ok, JSON.stringify(anulacion)).toBe(true);
        if (emision.ok) {
          expect(await vigentes(ticketId)).toBe(1);
        } else {
          expect(emision.error).toBe("TICKET_NO_FACTURABLE");
          expect(await vigentes(ticketId)).toBe(0);
        }
        expect((await delDia(ticketId)).saldado).toBeUndefined();
      }
    },
  );

  /** Lo que dice la anonimización REAL sobre las ventas de este cliente (las otras fuentes, como el saldo o la caja abierta, no se miran acá). */
  const traban = async (clienteId: string): Promise<boolean> => {
    const r = await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) => ({
      ok: true as const,
      valor: await armarAnonimizacionDePartesEnTx(
        tx.db,
        armarLecturasDeLaVentaSaldada(tx.db),
      ).anonimizacionDePartes.impedimentos.impedimentos(empresaId(e.empresa), clienteId),
    }));
    return valorDe(r).some((i) => i.modulo === "ventas");
  };

  it.each([
    [
      "pagada desde la cuenta",
      async (clienteId: string) => {
        await pagar(clienteId, "1000.00");
      },
    ],
    [
      "compensada",
      async (clienteId: string, ticketId: string) => {
        await compensar(clienteId, ticketId);
      },
    ],
  ])("una venta %s traba la anonimización hasta que su factura salió", async (_, saldar) => {
    const { clienteId, ticketId } = await venta();
    expect(await traban(clienteId)).toBe(true);
    await saldar(clienteId, ticketId);
    expect(await traban(clienteId)).toBe(true);
    const factura = valorDe(await facturar(ticketId));
    // En camino todavía puede ser rechazada: sigue trabando.
    expect(await traban(clienteId)).toBe(true);
    await fiscal.autorizar(e, factura.comprobanteId);
    expect(await traban(clienteId)).toBe(false);
  });

  it("una venta saldada solo con nota de crédito no traba: no se factura", async () => {
    const { clienteId, ticketId } = await venta();
    await notaDeCredito(clienteId, ticketId);
    expect(await traban(clienteId)).toBe(false);
  });

  /** Anular una venta a cuenta con su nota de crédito (dueño, 26/12/2026: «que el mismo importe no quede a favor dos veces»). */
  const saldoDe = async (clienteId: string) =>
    (
      await m.filas<{ s: string }>(
        "select coalesce(sum(importe), 0)::text as s from asiento_de_saldo where parte_id = $1 and sentido = 'A_COBRAR'",
        [clienteId],
      )
    )[0]?.s;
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
  /** La nota de crédito total, autorizada por ARCA, sin aplicar todavía a la cuenta. */
  const notaTotalAutorizada = async (ticketId: string): Promise<string> => {
    await facturarAntesDeCobrar(true);
    const f = valorDe(await facturar(ticketId));
    await facturarAntesDeCobrar(false);
    await fiscal.autorizar(e, f.comprobanteId);
    const nota = await fiscal.notaDeCredito(e, f.comprobanteId, "1000.00");
    await fiscal.autorizar(e, nota);
    return nota;
  };
  /** La misma secuencia que la composición: el ticket tomado primero y después la cuenta. */
  const aplicarALaCuenta = (nota: string, ticketId: string) =>
    m.entorno.ejecutar({ contexto: e.gerente }, async (tx) => {
      await (tx as unknown as TxDeApp).documentos.bloquearTicket(
        empresaId(e.empresa),
        ticketId as never,
      );
      return aplicarNotaDeCreditoEnTx(tx as unknown as TxDeNotaDeCredito, ctx(), {
        comprobanteId: nota,
        ticketId,
        nota: ars("1000.00"),
        acreditadoFirme: ars("1000.00"),
        devueltoEnCaja: ars("0.00"),
      });
    });
  const pedidoDeAnulacion = async (ticketId: string) => {
    const [ejemplar] = await m.filas<{ id: string }>(
      "select id from ticket_ejemplar where ticket_id = $1 and numero_de_ejemplar = 1",
      [ticketId],
    );
    return {
      sucursalDeTrabajo: e.sucursal,
      claveIdempotencia: claveNueva(),
      ticketId,
      ejemplarBaseId: ejemplar?.id as string,
      ejemplarNuevoId: nuevoId(),
      motivo: "Se cargó mal",
    };
  };

  it.each([
    ["sin pagar", null, "0.00"],
    ["pagada en parte", "400.00", "-400.00"],
    ["pagada entera", "1000.00", "-1000.00"],
  ])(
    "anular una venta %s con su nota aplicada deja a favor exactamente lo pagado, y repetirlo no suma",
    async (_, monto, esperado) => {
      const { clienteId, ticketId } = await venta();
      if (monto !== null) await pagar(clienteId, monto);
      valorDe(await aplicarALaCuenta(await notaTotalAutorizada(ticketId), ticketId));
      // Lo que se avisa antes de anular es lo que de verdad queda a favor.
      expect((await delDia(ticketId)).quedaAFavorAlAnular?.monto).toBe(monto ?? undefined);
      const pedido = await pedidoDeAnulacion(ticketId);
      valorDe(await m.casos.anularTicket(e.gerente, pedido));
      expect(await saldoDe(clienteId)).toBe(esperado);
      expect(valorDe(await m.casos.anularTicket(e.gerente, pedido)).yaExistia).toBe(true);
      expect(await saldoDe(clienteId)).toBe(esperado);
      expect(await estado(ticketId)).toBe("ANULADO");
    },
  );

  it("anular antes de que la nota llegue a la cuenta: al aplicarla después no suma nada", async () => {
    const { clienteId, ticketId } = await venta();
    await pagar(clienteId, "1000.00");
    const nota = await notaTotalAutorizada(ticketId);
    valorDe(await m.casos.anularTicket(e.gerente, await pedidoDeAnulacion(ticketId)));
    valorDe(await aplicarALaCuenta(nota, ticketId));
    expect(await saldoDe(clienteId)).toBe("-1000.00");
  });

  it("cobrada en la caja y con la nota aplicada: se anula sin devolver plata, que ya está a favor", async () => {
    const { clienteId, ticketId } = await venta();
    const caja = await m.cajaAbierta(e);
    const pedido = await pedidoDeAnulacion(ticketId);
    valorDe(
      await m.casos.cobrar(e.gerente, {
        claveIdempotencia: claveNueva(),
        ticketId,
        ejemplarId: pedido.ejemplarBaseId,
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: "1000.00" },
          },
        ],
      }),
    );
    valorDe(await aplicarALaCuenta(await notaTotalAutorizada(ticketId), ticketId));
    expect(await saldoDe(clienteId)).toBe("-1000.00");
    const egresos = () =>
      m.contar("select count(*) as n from movimiento_caja where empresa_id = $1", [e.empresa]);
    expect((await delDia(ticketId)).quedaAFavorAlAnular?.monto).toBe("1000.00");
    const antes = await egresos();
    const anulada = valorDe(
      await m.casos.anularTicket(e.gerente, { ...pedido, cajaId: caja.cajaId }),
    );
    expect(anulada.devolucion).toBeNull();
    expect(await egresos()).toBe(antes);
    expect(await saldoDe(clienteId)).toBe("-1000.00");
  });

  it("una venta compensada no se anula hasta anular la compensación; nada queda escrito", async () => {
    const { clienteId, ticketId } = await venta();
    const anularCompensacion = await compensar(clienteId, ticketId);
    const pedido = await pedidoDeAnulacion(ticketId);
    expect(await m.casos.anularTicket(e.gerente, pedido)).toEqual({
      ok: false,
      error: "ANULACION_DE_VENTA_COMPENSADA",
    });
    expect(await estado(ticketId)).toBe("EMITIDO");
    expect(await saldoDe(clienteId)).toBe("0.00");
    expect((await anularCompensacion()).ok).toBe(true);
    valorDe(await m.casos.anularTicket(e.gerente, pedido));
    expect(await saldoDe(clienteId)).toBe("0.00");
  });

  it("dos personas anulando a la vez: anula una sola y lo pagado queda a favor una vez", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const { clienteId, ticketId } = await venta();
      await pagar(clienteId, "1000.00");
      valorDe(await aplicarALaCuenta(await notaTotalAutorizada(ticketId), ticketId));
      const [uno, dos] = [await pedidoDeAnulacion(ticketId), await pedidoDeAnulacion(ticketId)];
      m.armarBarrera(2);
      const rs = await Promise.all([
        m.casos.anularTicket(e.gerente, uno),
        m.casos.anularTicket(e.gerente, dos),
      ]).finally(m.soltarBarrera);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(await saldoDe(clienteId)).toBe("-1000.00");
    }
  });

  it("anular y aplicar la nota a la vez: gane quien gane, lo pagado queda a favor una sola vez", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const { clienteId, ticketId } = await venta();
      await pagar(clienteId, "1000.00");
      const nota = await notaTotalAutorizada(ticketId);
      const pedido = await pedidoDeAnulacion(ticketId);
      const [anulada] = await Promise.all([
        m.casos.anularTicket(e.gerente, pedido),
        // Si pierde contra la anulación por un conflicto, el barrido la vuelve a intentar.
        aplicarALaCuenta(nota, ticketId).catch(() => null),
      ]);
      if (!anulada.ok) valorDe(await m.casos.anularTicket(e.gerente, pedido));
      valorDe(await aplicarALaCuenta(nota, ticketId));
      expect(await saldoDe(clienteId), `ronda ${String(ronda)}`).toBe("-1000.00");
    }
  });

  /** Una nota de crédito por una parte, autorizada y aplicada a la cuenta. */
  const notaParcialAplicada = async (ticketId: string, monto: string) => {
    await facturarAntesDeCobrar(true);
    const f = valorDe(await facturar(ticketId));
    await facturarAntesDeCobrar(false);
    await fiscal.autorizar(e, f.comprobanteId);
    const nota = await fiscal.notaDeCredito(e, f.comprobanteId, monto);
    await fiscal.autorizar(e, nota);
    valorDe(
      await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) => {
        await (tx as unknown as TxDeApp).documentos.bloquearTicket(
          empresaId(e.empresa),
          ticketId as never,
        );
        return aplicarNotaDeCreditoEnTx(tx as unknown as TxDeNotaDeCredito, ctx(), {
          comprobanteId: nota,
          ticketId,
          nota: ars(monto),
          acreditadoFirme: ars(monto),
          devueltoEnCaja: ars("0.00"),
        });
      }),
    );
  };
  const cobrarEnCaja = async (ticketId: string) => {
    const caja = await m.cajaAbierta(e);
    const pedido = await pedidoDeAnulacion(ticketId);
    valorDe(
      await m.casos.cobrar(e.gerente, {
        claveIdempotencia: claveNueva(),
        ticketId,
        ejemplarId: pedido.ejemplarBaseId,
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: "1000.00" },
          },
        ],
      }),
    );
  };

  it("con una nota parcial no se avisa que queda a favor: la anulación se va a rechazar", async () => {
    const { clienteId, ticketId } = await venta();
    await pagar(clienteId, "400.00");
    await notaParcialAplicada(ticketId, "500.00");
    const ficha = await delDia(ticketId);
    expect(ficha.quedaAFavorAlAnular).toBeUndefined();
    expect(ficha.sinDevolucionAlAnular).toBeUndefined();
    expect((await m.casos.anularTicket(e.gerente, await pedidoDeAnulacion(ticketId))).ok).toBe(
      false,
    );
  });

  it("cobrada en la caja con una nota parcial: ni aviso ni promesa de devolver en caja", async () => {
    const { ticketId } = await venta();
    await cobrarEnCaja(ticketId);
    await notaParcialAplicada(ticketId, "400.00");
    const ficha = await delDia(ticketId);
    expect(ficha.quedaAFavorAlAnular).toBeUndefined();
    expect(ficha.sinDevolucionAlAnular).toBe(true);
  });

  it("pagada en parte y compensada en parte: no se avisa saldo a favor y anular sigue pidiendo anular la compensación", async () => {
    const { clienteId, ticketId } = await venta();
    await pagar(clienteId, "400.00");
    const anularCompensacion = await compensar(clienteId, ticketId, "600.00");
    expect((await delDia(ticketId)).quedaAFavorAlAnular).toBeUndefined();
    expect(await m.casos.anularTicket(e.gerente, await pedidoDeAnulacion(ticketId))).toEqual({
      ok: false,
      error: "ANULACION_DE_VENTA_COMPENSADA",
    });
    expect((await anularCompensacion()).ok).toBe(true);
    expect((await delDia(ticketId)).quedaAFavorAlAnular?.monto).toBe("400.00");
  });

  it("con nota de crédito por una parte, anular se rechaza igual y el motivo lo dice; sin nota, el de siempre", async () => {
    const { ticketId } = await venta();
    await facturarAntesDeCobrar(true);
    const f = valorDe(await facturar(ticketId));
    await facturarAntesDeCobrar(false);
    await fiscal.autorizar(e, f.comprobanteId);
    const pedido = await pedidoDeAnulacion(ticketId);
    const conFactura = { error: "TICKET_CON_COMPROBANTE_VIGENTE", comprobanteId: f.comprobanteId };
    expect(await m.casos.anularTicket(e.gerente, pedido)).toEqual({ ok: false, error: conFactura });
    const nota = await fiscal.notaDeCredito(e, f.comprobanteId, "400.00");
    // Sin autorizar por ARCA la nota no cuenta.
    expect(await m.casos.anularTicket(e.gerente, pedido)).toEqual({ ok: false, error: conFactura });
    await fiscal.autorizar(e, nota);
    expect(await m.casos.anularTicket(e.gerente, pedido)).toEqual({
      ok: false,
      error: { ...conFactura, acreditadoEnParte: true },
    });
    // La ficha da la factura, para ir a hacer la nota por el resto.
    expect((await delDia(ticketId)).facturaId).toBe(f.comprobanteId);
    // Pedida la nota por el resto y sin respuesta de ARCA: se dice cuánto hay en trámite.
    await fiscal.notaDeCredito(e, f.comprobanteId, "600.00");
    expect(await m.casos.anularTicket(e.gerente, pedido)).toEqual({
      ok: false,
      error: { ...conFactura, acreditadoEnParte: true, restoEnTramite: "600.00" },
    });
    expect(await estado(ticketId)).toBe("EMITIDO");
  });

  /** Gasta en otra venta del cliente parte del saldo a favor que dejó la nota. */
  const usarElCredito = async (clienteId: string, ticketId: string, monto: string) => {
    const [credito] = await m.filas<{ id: string }>(
      "select excedente_asiento_id as id from nota_de_credito_aplicada_a_cuenta where ticket_id = $1",
      [ticketId],
    );
    const cargo = await asiento(clienteId, "A_COBRAR", "CARGO_DE_VENTA_A_CUENTA", "1000.00");
    valorDe(
      await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) =>
        imputarEnTx(tx as unknown as TxDeApp, e.gerente, {
          saldanteId: credito?.id as string,
          repartos: [{ saldadoId: cargo, importe: ars(monto) }],
          clave: claveNueva(),
        }),
      ),
    );
  };

  it.each([
    ["600.00", "400.00", "1000.00"],
    ["1000.00", undefined, undefined],
  ])("con %s del saldo a favor ya usados, queda %s de %s", async (usado, aviso, pagado) => {
    for (const enCaja of [false, true]) {
      const { clienteId, ticketId } = await venta();
      if (enCaja) await cobrarEnCaja(ticketId);
      else await pagar(clienteId, "1000.00");
      valorDe(await aplicarALaCuenta(await notaTotalAutorizada(ticketId), ticketId));
      expect((await delDia(ticketId)).quedaAFavorAlAnular?.monto).toBe("1000.00");
      await usarElCredito(clienteId, ticketId, usado);
      const ficha = await delDia(ticketId);
      expect(ficha.quedaAFavorAlAnular?.monto).toBe(aviso);
      // Lo pagado solo viaja cuando queda menos: la pantalla elige el texto con eso.
      expect(ficha.yaPagadoAlAnular?.monto).toBe(pagado);
      // Cobrada en la caja, anular sigue sin devolver plata aunque el aviso no salga.
      expect(ficha.sinDevolucionAlAnular).toBe(enCaja ? true : undefined);
    }
  });

  it("una caja anula mientras otra usa parte del saldo: las dos quedan enteras y el saldo no se usa dos veces", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const { clienteId, ticketId } = await venta();
      await pagar(clienteId, "1000.00");
      valorDe(await aplicarALaCuenta(await notaTotalAutorizada(ticketId), ticketId));
      expect((await delDia(ticketId)).yaPagadoAlAnular).toBeUndefined();
      const pedido = await pedidoDeAnulacion(ticketId);
      const [anulada, uso] = await Promise.allSettled([
        m.casos.anularTicket(e.gerente, pedido),
        usarElCredito(clienteId, ticketId, "600.00"),
      ]);
      // La que pierde por un conflicto entra entera al repetirla: nada queda a medias.
      if (anulada.status === "rejected" || !anulada.value.ok)
        valorDe(await m.casos.anularTicket(e.gerente, pedido));
      if (uso.status === "rejected") await usarElCredito(clienteId, ticketId, "600.00");
      expect(await estado(ticketId), `ronda ${String(ronda)}`).toBe("ANULADO");
      // -1000 pagados a favor + 1000 del cargo de la otra venta (600 saldados con ese crédito).
      expect(await saldoDe(clienteId), `ronda ${String(ronda)}`).toBe("0.00");
      expect(valorDe(await m.casos.anularTicket(e.gerente, pedido)).yaExistia).toBe(true);
      expect(await saldoDe(clienteId), `ronda ${String(ronda)}`).toBe("0.00");
    }
  });

  it("el detalle del servicio marca la venta saldada y no la suma en lo cobrado", async () => {
    const servicioId = nuevoId();
    valorDe(await m.casos.abrirServicio(e.gerente, { servicioId, sucursalId: e.sucursal }));
    const { clienteId, ticketId } = await venta();
    await compensar(clienteId, ticketId);
    const detalle = valorDe(await servicios.detalleDelServicio(ctx(), { servicioId }));
    expect(detalle.totalCobrado.monto).toBe("0.00");
    expect(detalle.tickets.find((t) => t.ticketId === ticketId)).toMatchObject({
      estado: "EMITIDO",
      totalCobrado: { monto: "0.00" },
      saldado: { compensado: { monto: "1000.00" } },
    });
  });

  /** A-78, cita 3: facturar una venta a cuenta que todavía se debe. */
  const facturarComo = (
    persona: typeof e.gerente,
    ticketId: string,
    clave = nuevaClaveDeFactura(),
  ) =>
    m.casos.emitirComprobanteDeTicket(
      { ...persona, ahora: fiscal.reloj.ahora() },
      {
        ticketId,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        puntoDeVentaId: e.pv,
        clave,
        sinElClientePropuesto: true,
      },
    );
  const movimientos = (clienteId: string) =>
    m.contar("select count(*) as n from asiento_de_saldo where parte_id = $1", [clienteId]);

  it.each([false, true])(
    "venta a cuenta impaga (perilla %s): el operador no la factura ni la lee para facturar, y no se escribe nada",
    async (encendida) => {
      await facturarAntesDeCobrar(encendida);
      try {
        const { ticketId } = await venta();
        const sinPermiso = { ok: false, error: "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR" };
        expect(await facturarComo(e.operador, ticketId)).toEqual(sinPermiso);
        expect(
          await m.consultas.ticketParaFacturar(
            { ...e.operador, ahora: fiscal.reloj.ahora() },
            { ticketId },
          ),
        ).toEqual(sinPermiso);
        expect(await vigentes(ticketId)).toBe(0);
      } finally {
        await facturarAntesDeCobrar(false);
      }
    },
  );

  it("la factura el gerente sin tocar la deuda; repetir la clave no factura dos veces y después de pagar no se ofrece de nuevo", async () => {
    const { clienteId, ticketId } = await venta();
    const [saldoAntes, movimientosAntes] = [await saldoDe(clienteId), await movimientos(clienteId)];
    const clave = nuevaClaveDeFactura();
    const primera = valorDe(await facturarComo(e.gerente, ticketId, clave));
    const segunda = valorDe(await facturarComo(e.gerente, ticketId, clave));
    expect(segunda).toMatchObject({ comprobanteId: primera.comprobanteId, yaExistia: true });
    expect(await vigentes(ticketId)).toBe(1);
    expect(await estado(ticketId)).toBe("EMITIDO");
    expect(await saldoDe(clienteId)).toBe(saldoAntes);
    expect(await movimientos(clienteId)).toBe(movimientosAntes);
    await fiscal.autorizar(e, primera.comprobanteId);
    await pagar(clienteId, "1000.00");
    expect(await pendientes()).not.toContain(ticketId);
    expect(await facturar(ticketId)).toMatchObject({
      ok: false,
      error: { error: "TICKET_YA_FACTURADO" },
    });
  });

  it("dos personas facturan la misma venta a cuenta a la vez: sale una sola factura", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const { ticketId } = await venta();
      m.armarBarrera(2);
      const dos = await Promise.all([
        facturarComo(e.gerente, ticketId),
        facturarComo(e.administrador, ticketId),
      ]).finally(m.soltarBarrera);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(await vigentes(ticketId)).toBe(1);
    }
  });

  /** A-78, puntos 10 y 11 y cita 3, punto 6: compensar pide la factura autorizada. */
  const intentarCompensar = async (clienteId: string, ticketId: string) => {
    const aPagar = await asiento(clienteId, "A_PAGAR", "CARGO_DE_FACTURA_DE_COMPRA", "1000.00");
    const antes = await movimientos(clienteId);
    const r = await crearCompensacion({
      transacciones: transaccionesDeLaHoja,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    }).compensarCuentas(ctx(), {
      claveDeIdempotencia: claveNueva(),
      parteId: clienteId,
      importe: { moneda: "ARS", monto: "1000.00" },
      referencia: null,
      aCobrar: [{ cargoId: await cargoDe(ticketId), importe: { moneda: "ARS", monto: "1000.00" } }],
      aPagar: [{ cargoId: aPagar, importe: { moneda: "ARS", monto: "1000.00" } }],
    });
    return { r, escritos: (await movimientos(clienteId)) - antes };
  };
  const pideFactura = (ticketId: string, situacion: string) => ({
    r: { ok: false, error: { error: "VENTA_SIN_FACTURA", ticketId, situacion } },
    escritos: 0,
  });

  it("no se compensa hasta que ARCA autorice: sin factura, en camino y rechazada se frenan sin escribir nada", async () => {
    exigirFactura = true;
    try {
      const { clienteId, ticketId } = await venta();
      expect(await intentarCompensar(clienteId, ticketId)).toMatchObject(
        pideFactura(ticketId, "SIN_FACTURA"),
      );
      const rechazada = valorDe(await facturar(ticketId));
      expect(await intentarCompensar(clienteId, ticketId)).toMatchObject(
        pideFactura(ticketId, "SIN_AUTORIZAR"),
      );
      fiscal.falsa.programar("RECHAZA");
      await fiscal.autorizar(e, rechazada.comprobanteId);
      expect(await intentarCompensar(clienteId, ticketId)).toMatchObject(
        pideFactura(ticketId, "RECHAZADA"),
      );
      // Rechazada, queda en «Pendientes de facturar» (cita 3, punto 6), aunque la perilla esté apagada.
      expect(await pendientes()).toContain(ticketId);

      const otra = valorDe(await facturar(ticketId));
      await fiscal.autorizar(e, otra.comprobanteId);
      expect((await intentarCompensar(clienteId, ticketId)).r.ok).toBe(true);
      expect(await pendientes()).not.toContain(ticketId);
      expect(await facturar(ticketId)).toMatchObject({ ok: false });
    } finally {
      exigirFactura = false;
    }
  });

  it("sin el módulo Facturación se compensa como siempre: «facturá primero» no tendría salida", async () => {
    exigirFactura = true;
    sinFacturacion = true;
    try {
      const { clienteId, ticketId } = await venta();
      expect((await intentarCompensar(clienteId, ticketId)).r.ok).toBe(true);
    } finally {
      exigirFactura = false;
      sinFacturacion = false;
    }
  });

  it("anulada con nota de crédito se dice «anulada», no «rechazada»", async () => {
    exigirFactura = true;
    try {
      const { clienteId, ticketId } = await venta();
      const factura = valorDe(await facturar(ticketId));
      await fiscal.autorizar(e, factura.comprobanteId);
      await fiscal.autorizar(e, await fiscal.notaDeCredito(e, factura.comprobanteId, "1000.00"));
      expect(await intentarCompensar(clienteId, ticketId)).toMatchObject(
        pideFactura(ticketId, "ANULADA"),
      );
    } finally {
      exigirFactura = false;
    }
  });

  it("compensar mientras otra persona factura: no entra sin la autorización de ARCA y queda una sola factura", async () => {
    exigirFactura = true;
    try {
      for (let ronda = 0; ronda < 4; ronda++) {
        const { clienteId, ticketId } = await venta();
        m.armarBarrera(2);
        const [emision, compensada] = await Promise.all([
          facturar(ticketId),
          intentarCompensar(clienteId, ticketId),
        ]).finally(m.soltarBarrera);
        expect(emision.ok, JSON.stringify(emision)).toBe(true);
        // La factura recién emitida todavía no tiene la respuesta de ARCA: compensar no puede haber entrado.
        expect(compensada.r).toMatchObject({ ok: false, error: { error: "VENTA_SIN_FACTURA" } });
        expect(compensada.escritos).toBe(0);
        expect(await vigentes(ticketId)).toBe(1);
      }
    } finally {
      exigirFactura = false;
    }
  });

  it("doble toque de «Compensar» con la factura autorizada: un solo efecto y la segunda devuelve lo hecho", async () => {
    exigirFactura = true;
    try {
      const { clienteId, ticketId } = await venta();
      const factura = valorDe(await facturar(ticketId));
      await fiscal.autorizar(e, factura.comprobanteId);
      const aPagar = await asiento(clienteId, "A_PAGAR", "CARGO_DE_FACTURA_DE_COMPRA", "1000.00");
      const antes = await movimientos(clienteId);
      const pesos = { moneda: "ARS", monto: "1000.00" };
      const casos = crearCompensacion({
        transacciones: transaccionesDeLaHoja,
        reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      });
      const pedido = {
        claveDeIdempotencia: claveNueva(),
        parteId: clienteId,
        importe: pesos,
        referencia: null,
        aCobrar: [{ cargoId: await cargoDe(ticketId), importe: pesos }],
        aPagar: [{ cargoId: aPagar, importe: pesos }],
      };
      m.armarBarrera(2);
      const dos = await Promise.all([
        casos.compensarCuentas(ctx(), pedido),
        casos.compensarCuentas(ctx(), pedido),
      ]).finally(m.soltarBarrera);
      expect(dos.map((r) => r.ok)).toEqual([true, true]);
      expect((await movimientos(clienteId)) - antes).toBe(2);
    } finally {
      exigirFactura = false;
    }
  });

  it("perilla apagada: una venta sin cobrar que NO está cargada a una cuenta no se factura, ni con el gerente (como hoy)", async () => {
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const { ticketId } = valorDe(
      await m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId: nuevoId() }),
    );
    for (const persona of [e.gerente, e.operador]) {
      expect(await facturarComo(persona, ticketId)).toEqual({
        ok: false,
        error: "TICKET_NO_FACTURABLE",
      });
    }
    expect(await pendientes()).not.toContain(ticketId);
    expect(await vigentes(ticketId)).toBe(0);
  });

  it("al operador la pantalla le dice a quién pedírselo, al abrir «Facturar» y al emitir", async () => {
    const d: DependenciasDeFacturarTicketsWeb = {
      casosDeUso: () => m.casos,
      consultas: () => m.consultas,
      respuesta: { registrar: () => undefined },
      clientePropuesto: () => Promise.resolve(null),
    };
    const { ticketId } = await venta();
    const operador = { ...e.operador, ahora: fiscal.reloj.ahora() };
    const pedido = {
      ticketId,
      puntoDeVentaId: e.pv,
      clave: nuevaClaveDeFactura(),
      receptor: receptorConsumidorFinal(),
      condicionDeVenta: ["CONTADO"],
    };
    for (const r of [
      await ticketParaEmitir(d, operador, { ticketId }),
      await emitirDesdeTicket(d, operador, pedido),
    ]) {
      expect(r).toMatchObject({
        ok: false,
        error: {
          codigo: "VENTAS_FACTURAR_SIN_COBRAR_SIN_PERMISO",
          clave: "ventas.error.facturar_sin_cobrar_sin_permiso",
        },
      });
    }
    expect(texto({}, "ventas.error.facturar_sin_cobrar_sin_permiso")).toBe(
      "Pedile a alguien con el permiso «Facturar ventas a cuenta sin cobrar» que la facture.",
    );
    expect(await vigentes(ticketId)).toBe(0);
  });

  it.each(["comprobantes.emitir", "ventas.ver", "comprobantes.emitir_ventas_impagas"])(
    "sin «%s» no se ofrece facturar: se dice qué permiso falta",
    async (accion) => {
      exigirFactura = true;
      sinPermiso = accion;
      try {
        const { clienteId, ticketId } = await venta();
        expect((await intentarCompensar(clienteId, ticketId)).r).toMatchObject({
          ok: false,
          error: { error: "VENTA_SIN_FACTURA", permisoQueFalta: accion },
        });
      } finally {
        exigirFactura = false;
        sinPermiso = null;
      }
    },
  );

  /** La opción «Facturar antes de cobrar» de «Configuración» (DEC-FIS-097 y 155): el plan es el tope y sin fila está encendida. */
  describe("la opción del negocio «facturar antes de cobrar»", () => {
    const config = () => configuracionDePrueba(m, REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE);
    /** Con la hora de ahora: los ajustes del plan que pone cada caso rigen desde que se cargan. */
    const hoy = (persona: typeof e.gerente) => ({ ...persona, ahora: fiscal.reloj.ahora() });
    const laOpcion = async (persona = e.gerente) =>
      valorDe(await config().interruptoresDeLaEmpresa(hoy(persona))).find(
        (i) => i.clave === "facturar_antes_de_cobrar",
      );
    const cambiar = (persona: typeof e.gerente, encendido: boolean, numeroVisto: number) =>
      config().cambiarInterruptor(hoy(persona), {
        clave: "facturar_antes_de_cobrar",
        encendido,
        numeroVisto,
      });
    const poner = async (encendido: boolean) =>
      valorDe(await cambiar(e.gerente, encendido, (await laOpcion())?.numero ?? 0));
    const filasDeLaOpcion = () =>
      m.contar(
        "select count(*) as n from interruptor_de_empresa where empresa_id = $1 and clave = 'facturar_antes_de_cobrar'",
        [e.empresa],
      );
    /** Una venta cerrada sin cobrar que no está cargada a ninguna cuenta. */
    const sinCobrar = async () => {
      const { cuenta } = await cuentaConLinea(m, e, e.gerente);
      return valorDe(
        await m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId: nuevoId() }),
      ).ticketId;
    };
    const noSeFactura = { ok: false, error: "TICKET_NO_FACTURABLE" };
    afterAll(async () => {
      if (base === null) return;
      await facturarAntesDeCobrar(false);
    });

    it("sin el plan no rige: se la muestra sin poder encenderla, y una venta sin cobrar no se factura", async () => {
      await facturarAntesDeCobrar(false);
      expect(await laOpcion()).toMatchObject({ incluida: false });
      const ticketId = await sinCobrar();
      expect(await facturarComo(e.gerente, ticketId)).toEqual(noSeFactura);
      expect(await pendientes()).not.toContain(ticketId);
    });

    it("con el plan viene encendida: quien ya factura emite sin cobrar, y la venta figura en «Pendientes»", async () => {
      await facturarAntesDeCobrar(true);
      expect(await laOpcion()).toMatchObject({ incluida: true, encendida: true, numero: 0 });
      const ticketId = await sinCobrar();
      expect(await pendientes()).toContain(ticketId);
      expect((await facturarComo(e.operador, ticketId)).ok).toBe(true);
    });

    it("apagada: no se factura sin cobrar, pero la venta a cuenta impaga la siguen facturando gerente y administrador", async () => {
      await facturarAntesDeCobrar(true);
      await poner(false);
      const ticketId = await sinCobrar();
      for (const persona of [e.gerente, e.administrador, e.operador]) {
        expect(await facturarComo(persona, ticketId)).toEqual(noSeFactura);
      }
      // Con la hoja ya abierta, el rechazo dice cómo seguir.
      const web: DependenciasDeFacturarTicketsWeb = {
        casosDeUso: () => m.casos,
        consultas: () => m.consultas,
        respuesta: { registrar: () => undefined },
        clientePropuesto: () => Promise.resolve(null),
      };
      expect(await ticketParaEmitir(web, hoy(e.gerente), { ticketId })).toMatchObject({
        ok: false,
        error: { clave: "ventas.error.ticket_no_facturable" },
      });
      // Y al tocar «Emitir factura» es un rechazo DEFINITIVO (no «no se sabe si se registró»): nada de reintentar.
      const emitida = await emitirDesdeTicket(web, hoy(e.gerente), {
        ticketId,
        puntoDeVentaId: e.pv,
        clave: nuevaClaveDeFactura(),
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
      });
      expect(emitida).toMatchObject({
        ok: false,
        error: { clave: "ventas.error.ticket_no_facturable", presentacion: "AVISO" },
      });
      expect(await vigentes(ticketId)).toBe(0);
      expect(await pendientes()).not.toContain(ticketId);
      for (const persona of [e.gerente, e.administrador]) {
        expect((await facturarComo(persona, (await venta()).ticketId)).ok).toBe(true);
      }
      expect(await facturarComo(e.operador, (await venta()).ticketId)).toEqual({
        ok: false,
        error: "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR",
      });
      // Vuelta a encender, rige en la acción siguiente.
      await poner(true);
      expect((await facturarComo(e.operador, ticketId)).ok).toBe(true);
    });

    it("la cambia solo quien tiene «Configurar ventas»; el doble toque y dos personas a la vez dejan una sola fila", async () => {
      await facturarAntesDeCobrar(true);
      await poner(true);
      const numeroVisto = (await laOpcion())?.numero ?? 0;
      for (const persona of [e.administrador, e.operador]) {
        expect(await cambiar(persona, false, numeroVisto)).toEqual({
          ok: false,
          error: "SIN_PERMISO",
        });
        expect(await laOpcion(persona)).toBeUndefined();
      }
      const antes = await filasDeLaOpcion();
      const apagar = () => cambiar(e.gerente, false, numeroVisto);
      const dos = await Promise.all([apagar(), apagar()]);
      expect(dos.map((r) => valorDe(r).yaEstaba).sort()).toEqual([false, true]);
      expect(await filasDeLaOpcion()).toBe(antes + 1);
      // Con lo que se veía antes del cambio no se la vuelve a encender.
      expect(await cambiar(e.gerente, true, numeroVisto)).toEqual({
        ok: false,
        error: "VERSION_DESACTUALIZADA",
      });
    });
  });
});
