import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { esConcurrenciaAgotada } from "./concurrencia-apoyo";
import {
  cuentaConLinea,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * VFCP-9 (DEC-VEN-100): anular un ticket COBRADO devuelve el dinero en la misma operación, por los medios con que se cobró y calculado por el
 * servidor. Casos de uso reales de ventas y de caja sobre una base real. Cubre: el dinero cuadra al centavo (uno y dos medios), todo o nada (sin sesión,
 * caja de otra sucursal, medio inactivo, una falla después de la devolución), que el servidor ignora lo que mande el cliente, las devoluciones previas
 * (parcial, por un medio cobrado, por un medio no usado, resto negativo, anulada, total), la idempotencia (misma clave, otra huella), la concurrencia (dos
 * anulaciones; anular y «Devolver» a la vez), los dos permisos, el aislamiento entre empresas y que la devolución de un ticket anulado no se anula.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Fila = Record<string, unknown>;
const ars = (monto: string) => ({ moneda: "ARS", monto });

function falla<E>(r: Readonly<{ ok: true; valor: unknown } | { ok: false; error: E }>): E {
  if (r.ok) throw new Error(`se esperaba un error y vino ok ${JSON.stringify(r.valor)}`);
  return r.error;
}

describe.skipIf(base === null)("ventas: anular un ticket cobrado devuelve el dinero", () => {
  let m: MundoDeVentas;
  /** Una falla inyectada a mitad de la operación: el nombre de la auditoría o `correccion` en la que revienta. */
  let fallaInyectada: string | null = null;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      conexiones: 16,
      ajustarTx: (tx) => ({
        ...tx,
        auditoria: {
          ...tx.auditoria,
          registrar: async (entrada) => {
            if (fallaInyectada === entrada.accion) throw new Error("falla inyectada");
            return tx.auditoria.registrar(entrada);
          },
        },
        tickets: {
          ...tx.tickets,
          insertarCorreccion: async (empresa, alta) => {
            if (fallaInyectada === "correccion") throw new Error("falla inyectada");
            return tx.tickets.insertarCorreccion(empresa, alta);
          },
        },
      }),
    });
  });
  afterAll(async () => {
    await m.cerrar();
  });

  type Caja = Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
  type Parte = readonly ["EFECTIVO" | "TARJETA_DEBITO" | "TRANSFERENCIA", string];

  /** Un ticket COBRADO por el camino real: las partes son (tipo de medio, monto) y suman un múltiplo de $ 1.000 (el producto vale $ 1.000). */
  async function vender(e: EscenarioDeVentas, caja: Caja, partes: readonly Parte[]) {
    const total = partes.reduce((s, [, monto]) => s + Number(monto), 0);
    const r = valorDe(
      await m.casos.venderYCobrar(e.gerente, {
        claveIdempotencia: nuevaClave(),
        cuentaId: nuevoId(),
        ejemplarId: nuevoId(),
        sucursalId: e.sucursal,
        lineas: [
          {
            lineaId: nuevoId(),
            productoId: e.producto,
            opcionIds: [],
            cantidad: String(total / 1000),
          },
        ],
        totalEsperado: ars(total.toFixed(2)),
        cobro: {
          cajaId: caja.cajaId,
          cobros: partes.map(([tipo, monto]) => ({
            medioDePagoId: caja.medios[tipo] as string,
            cuentaDeCobroId: null,
            importe: ars(monto),
          })),
        },
      }),
    );
    return { ticketId: r.ticketId, ...(await datosDelTicket(r.ticketId)) };
  }
  async function datosDelTicket(ticketId: string) {
    const ejemplar = (
      await m.filas<Fila>(
        "select id from ticket_ejemplar where ticket_id = $1 order by numero_de_ejemplar desc limit 1",
        [ticketId],
      )
    )[0];
    const cobranza = (
      await m.filas<Fila>("select id from cobranza_de_ticket where ticket_id = $1", [ticketId])
    )[0];
    return {
      ejemplarId: String(ejemplar?.["id"]),
      cobranzaId: cobranza === undefined ? "" : String(cobranza["id"]),
    };
  }
  type Ticket = Awaited<ReturnType<typeof vender>>;

  /** Un ticket EMITIDO (cerrado, sin cobrar). */
  async function emitido(e: EscenarioDeVentas, contexto: ContextoOperativo = e.gerente) {
    const { cuenta } = await cuentaConLinea(m, e, contexto);
    const c = valorDe(
      await m.casos.cerrarCuenta(contexto, { cuentaId: cuenta, ejemplarId: nuevoId() }),
    );
    return { ticketId: c.ticketId, ejemplarId: c.ejemplarId, cobranzaId: "" };
  }

  const pedido = (
    e: EscenarioDeVentas,
    t: Pick<Ticket, "ticketId" | "ejemplarId">,
    caja: Pick<Caja, "cajaId"> | null,
    cambios: { clave?: string; ejemplarNuevoId?: string; motivo?: string } = {},
  ) => ({
    claveIdempotencia: cambios.clave ?? nuevaClave(),
    ticketId: t.ticketId,
    ejemplarBaseId: t.ejemplarId,
    ejemplarNuevoId: cambios.ejemplarNuevoId ?? nuevoId(),
    motivo: cambios.motivo ?? "Cargado por error",
    sucursalDeTrabajo: e.sucursal,
    ...(caja === null ? {} : { cajaId: caja.cajaId }),
  });
  const anular = (
    e: EscenarioDeVentas,
    t: Pick<Ticket, "ticketId" | "ejemplarId">,
    caja: Pick<Caja, "cajaId"> | null,
    cambios: { clave?: string; ejemplarNuevoId?: string; motivo?: string } = {},
    contexto: ContextoOperativo = e.gerente,
  ) => m.casos.anularTicket(contexto, pedido(e, t, caja, cambios));

  const estado = async (ticketId: string) =>
    (await m.filas<Fila>("select estado from ticket where id = $1", [ticketId]))[0]?.["estado"];
  /** Todo lo que escribe la operación, contado: si algo falla, no cambia ni una fila. */
  const escrituras = async (e: EscenarioDeVentas, t: Pick<Ticket, "ticketId">) => ({
    estado: await estado(t.ticketId),
    ejemplares: await m.contar("select count(*) as n from ticket_ejemplar where ticket_id = $1", [
      t.ticketId,
    ]),
    correcciones: await m.contar(
      "select count(*) as n from ticket_correccion where empresa_id = $1",
      [e.empresa],
    ),
    movimientos: await m.contar("select count(*) as n from movimiento_caja where empresa_id = $1", [
      e.empresa,
    ]),
    actos: await m.contar("select count(*) as n from movimiento_de_dinero where empresa_id = $1", [
      e.empresa,
    ]),
    auditoria: await m.contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
      e.empresa,
    ]),
  });
  /** Lo devuelto por «Devolver» o por anular, por medio (tipo) y vigente (sin las anuladas). */
  const devueltoPorMedio = async (t: Pick<Ticket, "cobranzaId">) => {
    const filas = await m.filas<Fila>(
      `select mp.tipo, sum(d.importe)::text as total
         from movimiento_de_dinero d
         join movimiento_caja mc on mc.id = d.movimiento_id
         join medio_de_pago mp on mp.id = mc.medio_de_pago_id
        where d.devuelve_origen_id = $1
          and not exists (select 1 from movimiento_caja a where a.anula_a = d.movimiento_id and a.clase = 'ANULACION')
        group by mp.tipo order by mp.tipo`,
      [t.cobranzaId],
    );
    return Object.fromEntries(filas.map((f) => [String(f["tipo"]), String(f["total"])]));
  };
  /** El esperado de la sesión (fondo + cobros − egresos): lo que debería haber en la caja. */
  const esperadoDeLaSesion = async (caja: Caja) =>
    Number(
      (
        await m.filas<Fila>(
          "select coalesce(sum(importe), 0)::text as n from movimiento_caja where sesion_id = $1",
          [caja.sesionId],
        )
      )[0]?.["n"],
    );

  const devolver = (
    e: EscenarioDeVentas,
    caja: Caja,
    t: Pick<Ticket, "cobranzaId">,
    lineas: readonly Parte[],
    contexto: ContextoOperativo = e.gerente,
  ) =>
    m.caja.devolverDinero(contexto, {
      claveDeIdempotencia: nuevaClave(),
      cajaId: caja.cajaId,
      cobranzaId: t.cobranzaId,
      lineas: lineas.map(([tipo, monto]) => ({
        medioDePagoId: caja.medios[tipo] as string,
        cuentaDeCobroId: null,
        importe: ars(monto),
      })),
      motivo: "Producto en mal estado",
    });

  describe("el dinero cuadra", () => {
    it("un ticket de $ 10.000 en efectivo: anula, devuelve $ 10.000 exactos y la caja esperada baja $ 10.000", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "10000.00"]]);
      expect(await esperadoDeLaSesion(caja)).toBe(10000);
      const antes = await escrituras(e, t);

      const r = valorDe(await anular(e, t, caja));

      expect(r.estado).toBe("ANULADO");
      expect(r.yaExistia).toBe(false);
      expect(r.devolucion?.total).toEqual(ars("10000.00"));
      expect(r.devolucion?.lineas.map((l) => [l.importe.monto])).toEqual([["10000.00"]]);
      expect(await estado(t.ticketId)).toBe("ANULADO");
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "10000.00" });
      expect(await esperadoDeLaSesion(caja)).toBe(0);
      const despues = await escrituras(e, t);
      expect(despues.ejemplares).toBe(antes.ejemplares + 1);
      expect(despues.correcciones).toBe(antes.correcciones + 1);
      expect(despues.movimientos).toBe(antes.movimientos + 1);
      expect(despues.actos).toBe(antes.actos + 1);
      // La auditoría: la devolución y la anulación, con el pedido de devolución en la segunda y sin datos de tarjeta.
      const anulacion = (await m.auditoria(e.empresa, "TICKET_ANULADO")).at(-1);
      expect(anulacion?.["despues"]).toMatchObject({
        devolucionId: r.devolucion?.devolucionId,
        importeDevuelto: ars("10000.00"),
        medios: [{ importe: ars("10000.00") }],
      });
      expect(await m.auditoria(e.empresa, "DEVOLUCION_REGISTRADA")).toHaveLength(1);
    });

    it("cobrado en dos medios (efectivo $ 6.000 y tarjeta $ 4.000): una línea por medio con su importe, suma exacta, la devolución cita la cobranza", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      const r = valorDe(await anular(e, t, caja));
      expect(r.devolucion?.total).toEqual(ars("10000.00"));
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "6000.00", TARJETA_DEBITO: "4000.00" });
      expect(await esperadoDeLaSesion(caja)).toBe(0);
      const citadas = await m.contar(
        "select count(*) as n from movimiento_de_dinero where devuelve_origen_id = $1 and devolucion_id = $2",
        [t.cobranzaId, r.devolucion?.devolucionId],
      );
      expect(citadas).toBe(2);
    });
  });

  describe("todo o nada", () => {
    async function intentarYVerNada(
      e: EscenarioDeVentas,
      t: Ticket,
      intento: () => Promise<unknown>,
    ) {
      const antes = await escrituras(e, t);
      expect(antes.estado).toBe("COBRADO");
      const salida = await intento().then(
        (valor) => ({ valor }),
        (error: unknown) => ({ error }),
      );
      expect(await escrituras(e, t)).toEqual(antes);
      return salida;
    }

    it("sin sesión de caja abierta: no se anula nada y la clave no queda consumida", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "3000.00"]]);
      // Una caja de la sucursal SIN sesión abierta.
      const { rows } = await m.dueno.query<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Cerrada') returning id",
        [e.empresa, e.sucursal],
      );
      const cerrada = { cajaId: rows[0]?.id as string };
      const clave = nuevaClave();
      const ejemplarNuevoId = nuevoId();
      const s = await intentarYVerNada(e, t, async () =>
        falla(await anular(e, t, cerrada, { clave, ejemplarNuevoId })),
      );
      expect(s).toMatchObject({ valor: { codigo: "SIN_SESION_ABIERTA" } });
      // La misma clave sirve después con la caja abierta: no quedó consumida.
      const r = valorDe(await anular(e, t, caja, { clave, ejemplarNuevoId }));
      expect(r.estado).toBe("ANULADO");
    });

    it("caja abierta de OTRA sucursal: rechazo aunque esté abierta, y la caja de la otra sucursal no baja ni un centavo", async () => {
      const e = await m.escenario();
      const cajaA = await m.cajaAbierta(e);
      const cajaB = await m.cajaAbierta(e, { sucursal: e.otraSucursal, fondo: "5000.00" });
      const t = await vender(e, cajaA, [["EFECTIVO", "2000.00"]]);
      const esperadoB = await esperadoDeLaSesion(cajaB);
      const clave = nuevaClave();
      const ejemplarNuevoId = nuevoId();
      const s = await intentarYVerNada(e, t, async () =>
        falla(await anular(e, t, cajaB, { clave, ejemplarNuevoId })),
      );
      expect(s).toMatchObject({ valor: "CAJA_DE_OTRA_SUCURSAL" });
      expect(await esperadoDeLaSesion(cajaB)).toBe(esperadoB);
      // Con la caja de la sucursal del ticket sí, con la misma clave (el rechazo no la consumió).
      expect(valorDe(await anular(e, t, cajaA, { clave, ejemplarNuevoId })).estado).toBe("ANULADO");
      expect(await esperadoDeLaSesion(cajaB)).toBe(esperadoB);
    });

    it("sin caja de la sucursal del ticket abierta (la suya está en cierre) y con la de otra abierta: rechazo igual, no usa la otra por su cuenta", async () => {
      const e = await m.escenario();
      const cajaA = await m.cajaAbierta(e);
      const t = await vender(e, cajaA, [["EFECTIVO", "2000.00"]]);
      const cajaB = await m.cajaAbierta(e, { sucursal: e.otraSucursal, fondo: "5000.00" });
      valorDe(await m.caja.iniciarCierre(e.gerente, { sesionId: cajaA.sesionId }));
      const esperadoB = await esperadoDeLaSesion(cajaB);
      const antes = await escrituras(e, t);
      expect(falla(await anular(e, t, cajaB))).toBe("CAJA_DE_OTRA_SUCURSAL");
      expect(falla(await anular(e, t, cajaA))).toMatchObject({ codigo: "CAJA_EN_CIERRE" });
      expect(await escrituras(e, t)).toEqual(antes);
      expect(await esperadoDeLaSesion(cajaB)).toBe(esperadoB);
    });

    it("un medio con que se cobró que ya está inactivo: rechazo y no se escribe nada", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "1000.00"],
        ["TARJETA_DEBITO", "1000.00"],
      ]);
      await m.dueno.query("update medio_de_pago set activo = false where id = $1", [
        caja.medios["TARJETA_DEBITO"],
      ]);
      try {
        const antes = await escrituras(e, t);
        const r = await anular(e, t, caja);
        expect(r.ok).toBe(false);
        expect(await escrituras(e, t)).toEqual(antes);
      } finally {
        await m.dueno.query("update medio_de_pago set activo = true where id = $1", [
          caja.medios["TARJETA_DEBITO"],
        ]);
      }
    });

    it.each([["TICKET_ANULADO"], ["correccion"]])(
      "una falla DESPUÉS de la devolución (%s): el ticket sigue cobrado, cero filas nuevas y la clave no se consume",
      async (donde) => {
        const e = await m.escenario();
        const caja = await m.cajaAbierta(e);
        const t = await vender(e, caja, [["EFECTIVO", "4000.00"]]);
        const clave = nuevaClave();
        const ejemplarNuevoId = nuevoId();
        fallaInyectada = donde;
        try {
          const s = await intentarYVerNada(e, t, () =>
            anular(e, t, caja, { clave, ejemplarNuevoId }),
          );
          expect(s).toHaveProperty("error");
        } finally {
          fallaInyectada = null;
        }
        expect(await esperadoDeLaSesion(caja)).toBe(4000);
        const r = valorDe(await anular(e, t, caja, { clave, ejemplarNuevoId }));
        expect(r.yaExistia).toBe(false);
        expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "4000.00" });
      },
    );
  });

  describe("el servidor calcula; la pantalla solo manda la caja", () => {
    it("un pedido que trae líneas, importes o medios propios los IGNORA: da lo mismo que el pedido limpio", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const limpio = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      const sucio = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      const rLimpio = valorDe(await anular(e, limpio, caja));
      const conBasura = {
        ...pedido(e, sucio, caja),
        importe: ars("99999.00"),
        lineas: [{ medioDePagoId: caja.medios["TRANSFERENCIA"], importe: ars("123.00") }],
        medio: caja.medios["TRANSFERENCIA"],
      };
      const rSucio = valorDe(await m.casos.anularTicket(e.gerente, conBasura as never));
      expect(rSucio.devolucion?.total).toEqual(rLimpio.devolucion?.total);
      expect(rSucio.devolucion?.lineas.map((l) => l.importe)).toEqual(
        rLimpio.devolucion?.lineas.map((l) => l.importe),
      );
      expect(await devueltoPorMedio(sucio)).toEqual({
        EFECTIVO: "6000.00",
        TARJETA_DEBITO: "4000.00",
      });
    });

    it("un ticket sin cobrar con caja es DEVOLUCION_NO_CORRESPONDE; uno cobrado sin caja es CAJA_OBLIGATORIA; sin cobrar y sin caja se anula como siempre", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const sinCobrar = await emitido(e);
      const antesA = await escrituras(e, sinCobrar);
      expect(falla(await anular(e, sinCobrar, caja))).toBe("DEVOLUCION_NO_CORRESPONDE");
      expect(await escrituras(e, sinCobrar)).toEqual(antesA);

      const cobrado = await vender(e, caja, [["EFECTIVO", "1000.00"]]);
      const antesB = await escrituras(e, cobrado);
      expect(falla(await anular(e, cobrado, null))).toBe("CAJA_OBLIGATORIA");
      expect(await escrituras(e, cobrado)).toEqual(antesB);

      const esperado = await esperadoDeLaSesion(caja);
      const r = valorDe(await anular(e, sinCobrar, null));
      expect(r.estado).toBe("ANULADO");
      expect(r.devolucion).toBeNull();
      expect(await esperadoDeLaSesion(caja)).toBe(esperado);
    });
  });

  describe("con una devolución previa", () => {
    it("parcial por efectivo ($ 2.500 de $ 6.000 + $ 4.000): devuelve solo lo que queda, efectivo $ 3.500 y tarjeta $ 4.000", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      valorDe(await devolver(e, caja, t, [["EFECTIVO", "2500.00"]]));
      const esperado = await esperadoDeLaSesion(caja);
      // Un importe distinto desde el cliente ($ 10.000) se ignora.
      const r = valorDe(
        await m.casos.anularTicket(e.gerente, {
          ...pedido(e, t, caja),
          importe: ars("10000.00"),
        } as never),
      );
      expect(r.devolucion?.total).toEqual(ars("7500.00"));
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "6000.00", TARJETA_DEBITO: "4000.00" });
      expect(await esperadoDeLaSesion(caja)).toBe(esperado - 7500);
    });

    it("(a) por la tarjeta con que SÍ se cobró ($ 2.500): no bloquea; devuelve efectivo $ 6.000 y tarjeta $ 1.500", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      valorDe(await devolver(e, caja, t, [["TARJETA_DEBITO", "2500.00"]]));
      const antes = await escrituras(e, t);
      const r = valorDe(await anular(e, t, caja));
      expect(r.devolucion?.total).toEqual(ars("7500.00"));
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "6000.00", TARJETA_DEBITO: "4000.00" });
      const despues = await escrituras(e, t);
      // Dos egresos y dos actos nuevos (uno por medio con resto).
      expect(despues.movimientos).toBe(antes.movimientos + 2);
      expect(despues.actos).toBe(antes.actos + 2);
    });

    it("(b) por un medio NO usado en el cobro (transferencia en un ticket cobrado con efectivo y tarjeta): DEVOLUCION_PREVIA_POR_OTRO_MEDIO y no se escribe nada", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "1000.00"]]));
      const antes = await escrituras(e, t);
      expect(falla(await anular(e, t, caja))).toBe("DEVOLUCION_PREVIA_POR_OTRO_MEDIO");
      expect(await escrituras(e, t)).toEqual(antes);
    });

    it("(c) resto negativo por un par (se devolvió por tarjeta $ 4.500 y se cobró $ 4.000): DEVOLUCION_PREVIA_POR_OTRO_MEDIO y no se escribe nada", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      valorDe(await devolver(e, caja, t, [["TARJETA_DEBITO", "4500.00"]]));
      const antes = await escrituras(e, t);
      expect(falla(await anular(e, t, caja))).toBe("DEVOLUCION_PREVIA_POR_OTRO_MEDIO");
      expect(await escrituras(e, t)).toEqual(antes);
    });

    it("una devolución previa ANULADA no cuenta: se devuelve todo lo cobrado", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "5000.00"]]);
      const previa = valorDe(await devolver(e, caja, t, [["EFECTIVO", "2000.00"]]));
      valorDe(
        await m.caja.anularDevolucion(e.gerente, {
          claveDeIdempotencia: nuevaClave(),
          devolucionId: previa.devolucionId,
          motivo: "Se arrepintió",
        }),
      );
      const r = valorDe(await anular(e, t, caja));
      expect(r.devolucion?.total).toEqual(ars("5000.00"));
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "5000.00" });
    });

    it("ya devuelto todo por «Devolver»: se anula sin mover la caja", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "3000.00"]]);
      valorDe(await devolver(e, caja, t, [["EFECTIVO", "3000.00"]]));
      const esperado = await esperadoDeLaSesion(caja);
      // Sin nada por devolver no hace falta caja; si viene una, se valida igual (una de otra sucursal se rechaza sin escribir nada).
      const cajaAjena = await m.cajaAbierta(e, { sucursal: e.otraSucursal });
      const antes = await escrituras(e, t);
      expect(falla(await anular(e, t, cajaAjena))).toBe("CAJA_DE_OTRA_SUCURSAL");
      expect(await escrituras(e, t)).toEqual(antes);
      const r = valorDe(await anular(e, t, null));
      expect(r.estado).toBe("ANULADO");
      expect(r.devolucion?.devolucionId).toBeNull();
      expect(r.devolucion?.lineas).toEqual([]);
      const despues = await escrituras(e, t);
      expect(despues.movimientos).toBe(antes.movimientos);
      expect(despues.actos).toBe(antes.actos);
      expect(await esperadoDeLaSesion(caja)).toBe(esperado);
    });
  });

  describe("ya devuelto todo por otro medio", () => {
    it("efectivo $ 6.000 ya devuelto $ 6.000 por transferencia: no queda nada por devolver y se anula sin mover caja", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "6000.00"]]);
      valorDe(await devolver(e, caja, t, [["TRANSFERENCIA", "6000.00"]]));
      const antes = await escrituras(e, t);
      const r = valorDe(await anular(e, t, null));
      expect(r.estado).toBe("ANULADO");
      expect(r.devolucion?.devolucionId).toBeNull();
      const despues = await escrituras(e, t);
      expect(despues.movimientos).toBe(antes.movimientos);
      expect(despues.actos).toBe(antes.actos);
    });
  });

  describe("idempotencia", () => {
    it("el mismo pedido dos veces seguidas: una anulación y una devolución; la segunda es yaExistia y no toca la caja", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "2000.00"],
        ["TARJETA_DEBITO", "1000.00"],
      ]);
      const p = pedido(e, t, caja);
      const primera = valorDe(await m.casos.anularTicket(e.gerente, p));
      const entre = await escrituras(e, t);
      const segunda = valorDe(await m.casos.anularTicket(e.gerente, p));
      expect(segunda.yaExistia).toBe(true);
      expect(segunda.devolucion).toMatchObject({
        devolucionId: primera.devolucion?.devolucionId,
        total: ars("3000.00"),
      });
      expect(await escrituras(e, t)).toEqual(entre);
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "2000.00", TARJETA_DEBITO: "1000.00" });
    });

    it("la misma clave con otra caja o con otro motivo es CLAVE_REUTILIZADA y no escribe nada", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const otraCaja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "1000.00"]]);
      const p = pedido(e, t, caja);
      valorDe(await m.casos.anularTicket(e.gerente, p));
      const entre = await escrituras(e, t);
      expect(falla(await m.casos.anularTicket(e.gerente, { ...p, cajaId: otraCaja.cajaId }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(falla(await m.casos.anularTicket(e.gerente, { ...p, motivo: "Otro motivo" }))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(await escrituras(e, t)).toEqual(entre);
    });

    it("anular un ticket sin cobrar da lo de siempre y su repetición, lo hecho", async () => {
      const e = await m.escenario();
      const t = await emitido(e);
      const p = pedido(e, t, null);
      const primera = valorDe(await m.casos.anularTicket(e.gerente, p));
      expect(primera.devolucion).toBeNull();
      const segunda = valorDe(await m.casos.anularTicket(e.gerente, p));
      expect(segunda).toMatchObject({ yaExistia: true, devolucion: null });
    });
  });

  describe("concurrencia", () => {
    it("dos anulaciones del mismo ticket a la vez con claves distintas: una anula, la otra es TICKET_ANULADO, un solo juego de egresos", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [
        ["EFECTIVO", "6000.00"],
        ["TARJETA_DEBITO", "4000.00"],
      ]);
      m.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([anular(e, t, caja), anular(e, t, caja)]);
      } finally {
        m.soltarBarrera();
      }
      const ganadoras = resultados.filter((r) => r.ok);
      const perdedoras = resultados.filter((r) => !r.ok);
      expect(ganadoras).toHaveLength(1);
      expect(perdedoras).toHaveLength(1);
      const error = perdedoras[0] && !perdedoras[0].ok ? perdedoras[0].error : null;
      expect(error === "TICKET_ANULADO" || esConcurrenciaAgotada(error)).toBe(true);
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "6000.00", TARJETA_DEBITO: "4000.00" });
      expect(await esperadoDeLaSesion(caja)).toBe(0);
    });

    it("el doble clic de verdad: la MISMA anulación cuatro veces a la vez deja una anulación y un solo juego de egresos", async () => {
      for (let vuelta = 0; vuelta < 3; vuelta += 1) {
        const e = await m.escenario();
        const caja = await m.cajaAbierta(e);
        const t = await vender(e, caja, [["EFECTIVO", "6000.00"]]);
        const unico = pedido(e, t, caja);
        const resultados = await Promise.all(
          [1, 2, 3, 4].map(() => m.casos.anularTicket(e.gerente, unico)),
        );
        expect(resultados.some((r) => r.ok)).toBe(true);
        for (const r of resultados) {
          if (!r.ok) expect(esConcurrenciaAgotada(r.error), JSON.stringify(r.error)).toBe(true);
        }
        expect(resultados.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
        expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "6000.00" });
        expect(await esperadoDeLaSesion(caja)).toBe(0);
      }
    });

    it("el mismo «Devolver» (misma clave) cuatro veces a la vez deja un solo egreso", async () => {
      for (let vuelta = 0; vuelta < 3; vuelta += 1) {
        const e = await m.escenario();
        const caja = await m.cajaAbierta(e);
        const t = await vender(e, caja, [["EFECTIVO", "8000.00"]]);
        const unico = {
          claveDeIdempotencia: nuevaClave(),
          cajaId: caja.cajaId,
          cobranzaId: t.cobranzaId,
          lineas: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: ars("3000.00"),
            },
          ],
          motivo: "Producto en mal estado",
        };
        const resultados = await Promise.all(
          [1, 2, 3, 4].map(() => m.caja.devolverDinero(e.gerente, unico)),
        );
        expect(resultados.some((r) => r.ok)).toBe(true);
        for (const r of resultados) {
          if (!r.ok) expect(esConcurrenciaAgotada(r.error), JSON.stringify(r.error)).toBe(true);
        }
        expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "3000.00" });
        expect(await esperadoDeLaSesion(caja)).toBe(5000);
      }
    });

    it("anular y «Devolver» a la vez sobre la misma cobranza: nunca sale más de lo cobrado y no queda nada a medias", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "8000.00"]]);
      m.armarBarrera(2);
      let anulada, devuelta;
      try {
        [anulada, devuelta] = await Promise.all([
          anular(e, t, caja),
          devolver(e, caja, t, [["EFECTIVO", "3000.00"]]),
        ]);
      } finally {
        m.soltarBarrera();
      }
      const devuelto = Number((await devueltoPorMedio(t))["EFECTIVO"] ?? "0");
      expect(devuelto).toBeLessThanOrEqual(8000);
      if (anulada.ok) {
        // Anuló: si la devolución suelta también entró, el total es EXACTAMENTE lo cobrado; si no, anular devolvió todo.
        expect(devuelto).toBe(8000);
        expect(await estado(t.ticketId)).toBe("ANULADO");
      } else {
        expect(await estado(t.ticketId)).toBe("COBRADO");
        expect(devuelto).toBe(devuelta.ok ? 3000 : 0);
        expect(esConcurrenciaAgotada(anulada.error) || typeof anulada.error === "string").toBe(
          true,
        );
      }
    });
  });

  describe("la devolución de un ticket anulado no se anula", () => {
    it("DEVOLUCION_DE_TICKET_ANULADO y no se escribe nada; la de un ticket que no está anulado se anula como siempre", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "4000.00"]]);
      const r = valorDe(await anular(e, t, caja));
      const devolucionId = r.devolucion?.devolucionId as string;
      const antes = await escrituras(e, t);
      expect(
        falla(
          await m.caja.anularDevolucion(e.gerente, {
            claveDeIdempotencia: nuevaClave(),
            devolucionId,
            motivo: "Para quedarme con la plata",
          }),
        ),
      ).toBe("DEVOLUCION_DE_TICKET_ANULADO");
      expect(await escrituras(e, t)).toEqual(antes);
      expect(await devueltoPorMedio(t)).toEqual({ EFECTIVO: "4000.00" });

      const otro = await vender(e, caja, [["EFECTIVO", "1000.00"]]);
      const suelta = valorDe(await devolver(e, caja, otro, [["EFECTIVO", "400.00"]]));
      valorDe(
        await m.caja.anularDevolucion(e.gerente, {
          claveDeIdempotencia: nuevaClave(),
          devolucionId: suelta.devolucionId,
          motivo: "Se arrepintió",
        }),
      );
    });
  });

  describe("permisos y aislamiento", () => {
    it("sin `devoluciones.registrar` (un operador) no se anula un cobrado, antes de escribir; sí uno sin cobrar", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const cobrado = await vender(e, caja, [["EFECTIVO", "1000.00"]]);
      const antes = await escrituras(e, cobrado);
      expect(falla(await anular(e, cobrado, caja, {}, e.operador))).toBe("SIN_PERMISO");
      expect(await escrituras(e, cobrado)).toEqual(antes);
      const sinCobrar = await emitido(e, e.operador);
      expect(valorDe(await anular(e, sinCobrar, null, {}, e.operador)).estado).toBe("ANULADO");
    });

    it("otra empresa: el ticket y la caja no existen para ella, y no se escribe nada", async () => {
      const e = await m.escenario();
      const otra = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const cajaAjena = await m.cajaAbierta(otra);
      const t = await vender(e, caja, [["EFECTIVO", "1000.00"]]);
      const antes = await escrituras(e, t);
      // Otra empresa con el ticket ajeno.
      expect(falla(await m.casos.anularTicket(otra.gerente, pedido(otra, t, cajaAjena)))).toBe(
        "TICKET_NO_ENCONTRADO",
      );
      // La empresa del ticket con la caja de otra empresa.
      expect(falla(await anular(e, t, cajaAjena))).toBe("CAJA_NO_ENCONTRADA");
      expect(await escrituras(e, t)).toEqual(antes);
    });

    it("un ticket de otra sucursal de la empresa es TICKET_NO_ENCONTRADO", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, [["EFECTIVO", "1000.00"]]);
      const antes = await escrituras(e, t);
      expect(
        falla(
          await m.casos.anularTicket(e.gerente, {
            ...pedido(e, t, caja),
            sucursalDeTrabajo: e.otraSucursal,
          }),
        ),
      ).toBe("TICKET_NO_ENCONTRADO");
      expect(await escrituras(e, t)).toEqual(antes);
    });
  });

  describe("eligiendo el medio de devolución (DEC-VEN-120)", () => {
    const par = (caja: Caja, tipo: Parte[0], cuentaDeCobroId: string | null = null) => ({
      medioDePagoId: caja.medios[tipo] as string,
      cuentaDeCobroId,
    });
    const anularCon = (
      e: EscenarioDeVentas,
      t: Ticket,
      caja: Caja,
      cambiosDeMedio: NonNullable<
        Parameters<MundoDeVentas["casos"]["anularTicket"]>[1]["cambiosDeMedio"]
      >,
      cambios: { clave?: string; ejemplarNuevoId?: string } = {},
      contexto: ContextoOperativo = e.gerente,
    ) => m.casos.anularTicket(contexto, { ...pedido(e, t, caja, cambios), cambiosDeMedio });
    const mixto = [
      ["EFECTIVO", "5999.99"],
      ["TARJETA_DEBITO", "4000.01"],
    ] as const;

    it("la parte cobrada con tarjeta sale por transferencia, al centavo, y queda auditado", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, mixto);
      const r = valorDe(
        await anularCon(e, t, caja, [
          { de: par(caja, "TARJETA_DEBITO"), a: par(caja, "TRANSFERENCIA") },
        ]),
      );
      expect(r.devolucion?.total).toEqual(ars("10000.00"));
      expect(await devueltoPorMedio(t)).toEqual({
        EFECTIVO: "5999.99",
        TRANSFERENCIA: "4000.01",
      });
      const auditado = await m.filas<Fila>(
        "select despues from auditoria_empresa where accion = 'TICKET_ANULADO' and entidad_id = $1",
        [t.ticketId],
      );
      expect(auditado[0]?.["despues"]).toMatchObject({
        cambiosDeMedio: [{ de: par(caja, "TARJETA_DEBITO"), a: par(caja, "TRANSFERENCIA") }],
      });
    });

    it("todo a efectivo: una sola línea sumada; sin efectivo suficiente no se escribe nada", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e, { fondo: "4000.01" });
      const t = await vender(e, caja, mixto);
      const cambio = [{ de: par(caja, "TARJETA_DEBITO"), a: par(caja, "EFECTIVO") }];
      const r = valorDe(await anularCon(e, t, caja, cambio));
      expect(r.devolucion?.lineas).toEqual([
        { ...par(caja, "EFECTIVO"), importe: ars("10000.00") },
      ]);
      // Fondo 4.000,01 + efectivo 5.999,99 salen enteros; lo que queda en la sesión es el cobro con tarjeta.
      expect(await esperadoDeLaSesion(caja)).toBe(4000.01);

      const pobre = await m.escenario();
      const otraCaja = await m.cajaAbierta(pobre, { fondo: "0.00" });
      const u = await vender(pobre, otraCaja, mixto);
      const antes = await escrituras(pobre, u);
      expect(
        falla(
          await anularCon(pobre, u, otraCaja, [
            { de: par(otraCaja, "TARJETA_DEBITO"), a: par(otraCaja, "EFECTIVO") },
          ]),
        ),
      ).toBe("CAJA_SIN_EFECTIVO_SUFICIENTE");
      expect(await escrituras(pobre, u)).toEqual(antes);
    });

    it("el mismo pedido dos veces es una sola devolución; la misma clave con otro medio es CLAVE_REUTILIZADA", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, mixto);
      const cambio = [{ de: par(caja, "TARJETA_DEBITO"), a: par(caja, "TRANSFERENCIA") }];
      const ids = { clave: nuevaClave(), ejemplarNuevoId: nuevoId() };
      valorDe(await anularCon(e, t, caja, cambio, ids));
      const despues = await escrituras(e, t);
      expect(valorDe(await anularCon(e, t, caja, cambio, ids)).yaExistia).toBe(true);
      expect(falla(await anularCon(e, t, caja, [], ids))).toBe("CLAVE_REUTILIZADA");
      expect(await escrituras(e, t)).toEqual(despues);
    });

    it("dos usuarios a la vez con medios distintos: entra uno solo y no se devuelve dos veces", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, mixto);
      m.armarBarrera(2);
      let resultados;
      try {
        resultados = await Promise.all([
          anularCon(e, t, caja, [
            { de: par(caja, "TARJETA_DEBITO"), a: par(caja, "TRANSFERENCIA") },
          ]),
          anular(e, t, caja),
        ]);
      } finally {
        m.soltarBarrera();
      }
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      const total = Object.values(await devueltoPorMedio(t)).reduce(
        (s, v) => s + Math.round(Number(v) * 100),
        0,
      );
      expect(total).toBe(1_000_000);
    });

    it("anular con otro medio y «Devolver» a la vez: nunca sale más de lo cobrado", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, mixto);
      m.armarBarrera(2);
      let anulada;
      try {
        [anulada] = await Promise.all([
          anularCon(e, t, caja, [
            { de: par(caja, "TARJETA_DEBITO"), a: par(caja, "TRANSFERENCIA") },
          ]),
          devolver(e, caja, t, [["EFECTIVO", "3000.00"]]),
        ]);
      } finally {
        m.soltarBarrera();
      }
      const total = Object.values(await devueltoPorMedio(t)).reduce(
        (s, v) => s + Math.round(Number(v) * 100),
        0,
      );
      expect(total).toBeLessThanOrEqual(1_000_000);
      if (anulada.ok) expect(total).toBe(1_000_000);
      else expect(await estado(t.ticketId)).toBe("COBRADO");
    });

    it("rechaza sin escribir: origen no cobrado, destino inexistente, de otra empresa o inactivo, y cuenta que no existe", async () => {
      const e = await m.escenario();
      const otra = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const ajena = await m.cajaAbierta(otra);
      const t = await vender(e, caja, mixto);
      const de = par(caja, "TARJETA_DEBITO");
      const antes = await escrituras(e, t);
      const rechaza = async (cambio: Parameters<typeof anularCon>[3]) => {
        expect((await anularCon(e, t, caja, cambio)).ok).toBe(false);
        expect(await escrituras(e, t)).toEqual(antes);
      };
      await rechaza([{ de: par(caja, "TRANSFERENCIA"), a: de }]);
      await rechaza([{ de, a: { medioDePagoId: nuevoId(), cuentaDeCobroId: null } }]);
      await rechaza([{ de, a: par(ajena, "TRANSFERENCIA") }]);
      await rechaza([{ de, a: par(caja, "TRANSFERENCIA", nuevoId()) }]);
      await m.dueno.query("update medio_de_pago set activo = false where id = $1", [
        caja.medios["TRANSFERENCIA"],
      ]);
      try {
        await rechaza([{ de, a: par(caja, "TRANSFERENCIA") }]);
      } finally {
        await m.dueno.query("update medio_de_pago set activo = true where id = $1", [
          caja.medios["TRANSFERENCIA"],
        ]);
      }
    });

    it("sin permiso de devoluciones no se anula; un ticket sin cobrar no admite cambios de medio", async () => {
      const e = await m.escenario();
      const caja = await m.cajaAbierta(e);
      const t = await vender(e, caja, mixto);
      const cambio = [{ de: par(caja, "TARJETA_DEBITO"), a: par(caja, "TRANSFERENCIA") }];
      expect(falla(await anularCon(e, t, caja, cambio, {}, e.operador))).toBe("SIN_PERMISO");
      const sinCobrar = await emitido(e);
      expect(
        falla(
          await m.casos.anularTicket(e.gerente, {
            ...pedido(e, sinCobrar, null),
            cambiosDeMedio: cambio,
          }),
        ),
      ).toBe("DEVOLUCION_NO_CORRESPONDE");
    });
  });
});
