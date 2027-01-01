import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { type DependenciasDeCobrarDeudaWeb } from "../../src/composicion/cobrar-deuda-web";
import {
  crearCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
} from "../../src/composicion/cobranza-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { armarPiezasDeNotasEnTx } from "../../src/composicion/piezas-de-notas";
import type { Transacciones } from "../../src/puertos/transacciones";
import { apoyoDeRefacturar, pesos } from "./ventas-refacturar-apoyo";
import { claveNueva } from "./caja-apoyo";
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
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

/**
 * El tope de devolución en caja de un ticket que se volvió a facturar, con los casos de uso, el trabajo de la nota y la base reales: con factura vigente cuentan solo SUS notas de crédito.
 * Previene: devolver con la nota de la factura reemplazada quedando la factura nueva vigente.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

type Apoyo = ReturnType<typeof apoyoDeRefacturar>;

describe.skipIf(base === null)("ventas: tope de devolución de un ticket vuelto a facturar", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeFacturacionDeTickets;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  let venta: Apoyo["venta"];
  let facturarAntesDeCobrar: Apoyo["facturarAntesDeCobrar"];
  let facturar: Apoyo["facturar"];
  let autorizada: Apoyo["autorizada"];
  let nota: Apoyo["nota"];
  let aplicar: Apoyo["aplicar"];
  let facturarYAnular: Apoyo["facturarYAnular"];
  let cobrarEnCaja: Apoyo["cobrarEnCaja"];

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
    const transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
    const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
    const cobro: DependenciasDeCobrarDeudaWeb = {
      cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
      lecturas: () => crearLecturasDeCobrarDeuda({ transacciones, reglas }),
      cajas: () => m.consultas,
      respuesta: { registrar: () => undefined },
    };
    ({
      venta,
      facturarAntesDeCobrar,
      facturar,
      autorizada,
      nota,
      aplicar,
      facturarYAnular,
      cobrarEnCaja,
    } = apoyoDeRefacturar(m, e, fiscal, cobro));
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  const ctx = () => ({ ...e.gerente, ahora: fiscal.reloj.ahora() });
  /** Una venta de mostrador (sin cliente), emitida. */
  const mostrador = async () => {
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const ejemplarId = nuevoId();
    const t = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId,
        totalEsperado: pesos("1000.00"),
      }),
    );
    return { ticketId: t.ticketId, ejemplarId };
  };
  const devolvedor =
    (c: Awaited<ReturnType<Apoyo["cobrarEnCaja"]>>) =>
    (monto = "1000.00", clave = claveNueva()) =>
      m.caja.devolverDinero(e.gerente, {
        claveDeIdempotencia: clave,
        cajaId: c.caja.cajaId,
        cobranzaId: c.cobranzaId,
        motivo: "Producto en mal estado",
        lineas: [{ medioDePagoId: c.efectivo, cuentaDeCobroId: null, importe: pesos(monto) }],
      });
  const superaElTope = { ok: false, error: { error: "DEVOLUCION_SUPERA_EL_TOPE" } };
  const egresos = (cobranzaId: string) =>
    m.contar("select count(*) as n from movimiento_de_dinero where devuelve_origen_id = $1", [
      cobranzaId,
    ]);

  describe.each([
    ["mostrador", () => mostrador()],
    ["a cuenta", () => venta()],
  ])("%s", (_, vender) => {
    it.each([
      ["ya aplicada", true],
      ["sin aplicar", false],
    ])("facturada de nuevo con la nota vieja %s: esa nota no habilita devolver", async (__, ya) => {
      await facturarAntesDeCobrar(true);
      const v = await vender();
      const c = await cobrarEnCaja(v);
      const vieja = await nota(await autorizada(v.ticketId));
      if (ya) await aplicar(vieja);
      valorDe(await facturar(v.ticketId));
      if (!ya) await aplicar(vieja);
      expect(await devolvedor(c)()).toEqual({
        ok: false,
        error: "DEVOLUCION_REQUIERE_NOTA_DE_CREDITO",
      });
      expect(await egresos(c.cobranzaId)).toBe(0);
    });

    it("la nota de la factura vigente sí habilita: dos devoluciones a la vez y repetidas devuelven una sola vez", async () => {
      await facturarAntesDeCobrar(true);
      const v = await vender();
      const c = await cobrarEnCaja(v);
      await facturarYAnular(v.ticketId);
      const nueva = await nota(await autorizada(v.ticketId));
      const devolver = devolvedor(c);
      const clave = claveNueva();
      // La nota nueva todavía no llegó a la cuenta: el respaldo es el de la factura vigente.
      m.armarBarrera(2);
      const dos = await Promise.all([
        devolver("1000.00", clave),
        devolver("1000.00", claveNueva()),
      ]).finally(m.soltarBarrera);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(await egresos(c.cobranzaId)).toBe(1);
      await aplicar(nueva);
      expect(await devolver("1.00")).toMatchObject(superaElTope);
      expect(await egresos(c.cobranzaId)).toBe(1);
    });

    it("sin factura reemplazada no cambia: con su nota se devuelve y el doble toque no repite", async () => {
      await facturarAntesDeCobrar(true);
      const v = await vender();
      const c = await cobrarEnCaja(v);
      const unica = await nota(await autorizada(v.ticketId));
      const devolver = devolvedor(c);
      const clave = claveNueva();
      valorDe(await devolver("1000.00", clave));
      expect((await devolver("1000.00", clave)).ok).toBe(true);
      expect(await egresos(c.cobranzaId)).toBe(1);
      await aplicar(unica);
      expect(await devolver("1.00")).toMatchObject(superaElTope);
    });
  });

  describe("no se factura de nuevo una venta con devolución", () => {
    const CON_DEVOLUCION = { ok: false, error: "TICKET_CON_DEVOLUCION" };
    /** Cobrada en la caja, facturada, y con la nota total autorizada (y en la cuenta). */
    const anulada = async () => {
      await facturarAntesDeCobrar(true);
      const v = await venta();
      const c = await cobrarEnCaja(v);
      const id = await autorizada(v.ticketId);
      const hecha = await nota(id);
      return { v, c, devolver: devolvedor(c), nota: hecha };
    };
    const documentos = (ticketId: string) =>
      m.contar("select count(*) as n from documento_de_ticket where ticket_id = $1", [ticketId]);
    const asientos = (clienteId: string) =>
      m.contar("select count(*) as n from asiento_de_saldo where parte_id = $1", [clienteId]);

    it.each([
      ["total", "1000.00"],
      ["parcial", "0.01"],
    ])(
      "devolución %s: se rechaza sin escribir nada, también al abrir «Facturar»",
      async (_, monto) => {
        const { v, devolver } = await anulada();
        valorDe(await devolver(monto));
        const antes = [await documentos(v.ticketId), await asientos(v.clienteId)];
        expect(await facturar(v.ticketId)).toEqual(CON_DEVOLUCION);
        // Dos facturadores a la vez: ninguno emite. Quien no puede anular devoluciones lee a quién pedírselo.
        const dos = await Promise.all([
          facturar(v.ticketId),
          facturar(v.ticketId, nuevaClaveDeFactura(), e.administrador),
        ]);
        expect(dos).toEqual([CON_DEVOLUCION, CON_DEVOLUCION]);
        expect(await facturar(v.ticketId, nuevaClaveDeFactura(), e.operador)).toEqual({
          ok: false,
          error: "TICKET_CON_DEVOLUCION_SIN_PERMISO",
        });
        expect(await m.consultas.ticketParaFacturar(ctx(), { ticketId: v.ticketId })).toEqual(
          CON_DEVOLUCION,
        );
        expect([await documentos(v.ticketId), await asientos(v.clienteId)]).toEqual(antes);
      },
    );

    it("sin devolución, o con la devolución anulada, se factura de nuevo", async () => {
      const sin = await anulada();
      valorDe(await facturar(sin.v.ticketId));

      const conError = await anulada();
      const hecha = valorDe(await conError.devolver("1000.00"));
      valorDe(
        await m.caja.anularDevolucion(e.gerente, {
          claveDeIdempotencia: claveNueva(),
          devolucionId: hecha.devolucionId,
          motivo: "Se devolvió por error",
        }),
      );
      valorDe(await facturar(conError.v.ticketId));
    });

    it("una factura que ARCA rechazó no cuenta: con devolución se puede volver a intentar", async () => {
      await facturarAntesDeCobrar(true);
      const v = await venta();
      const c = await cobrarEnCaja(v);
      const primera = valorDe(await facturar(v.ticketId));
      fiscal.falsa.programar("RECHAZA");
      await fiscal.autorizar(e, primera.comprobanteId);
      valorDe(await devolvedor(c)("10.00"));
      valorDe(await facturar(v.ticketId));
    });

    it("devolver y facturar de nuevo a la vez: gana una sola", async () => {
      for (let ronda = 0; ronda < 5; ronda++) {
        const { v, c, devolver } = await anulada();
        m.armarBarrera(2);
        const [devolucion, emision] = await Promise.all([devolver(), facturar(v.ticketId)]).finally(
          m.soltarBarrera,
        );
        expect([devolucion.ok, emision.ok].filter(Boolean), `ronda ${String(ronda)}`).toHaveLength(
          1,
        );
        expect(await egresos(c.cobranzaId)).toBe(devolucion.ok ? 1 : 0);
        expect(await documentos(v.ticketId)).toBe(emision.ok ? 2 : 1);
      }
    });

    it("sin permiso de facturar o desde otra empresa no se informa ni se escribe", async () => {
      const otra = await escenarioFacturable(m);
      const { v, devolver } = await anulada();
      valorDe(await devolver());
      const ajeno = { ...e.gerente, personaId: otra.gerente.personaId };
      // Quien no es de la empresa se queda en el guard: ni se entera de la devolución.
      const rechazo = await facturar(v.ticketId, nuevaClaveDeFactura(), ajeno);
      expect([rechazo.ok, JSON.stringify(rechazo).includes("DEVOLUCION")]).toEqual([false, false]);
      expect(
        await m.consultas.ticketParaFacturar(
          { ...otra.gerente, ahora: fiscal.reloj.ahora() },
          { ticketId: v.ticketId },
        ),
      ).toEqual({ ok: false, error: "TICKET_NO_ENCONTRADO" });
      expect(await documentos(v.ticketId)).toBe(1);
    });

    /** Lo que «Pendientes de facturar» trae, como lo ve esa persona: id de ticket → motivo. */
    const pendientes = async (persona = e.gerente, sucursalId?: string) => {
      const r = await m.consultas.ticketsPendientesDeFacturar(
        { ...persona, ahora: fiscal.reloj.ahora() },
        { limite: 100, ...(sucursalId === undefined ? {} : { sucursalId }) },
      );
      return new Map(valorDe(r).tickets.map((t) => [t.ticketId, t.motivo]));
    };

    it("«Pendientes» no trae la venta con devolución, total o parcial; anulada la devolución vuelve, y el resto no cambia", async () => {
      const total = await anulada();
      const parcial = await anulada();
      const sin = await anulada();
      const mostradorConDevolucion = await mostrador();
      const cobrado = await cobrarEnCaja(mostradorConDevolucion);
      await nota(await autorizada(mostradorConDevolucion.ticketId));
      const antes = await pendientes();
      const todos = [total.v, parcial.v, sin.v, mostradorConDevolucion].map((v) => v.ticketId);
      expect(todos.map((t) => antes.get(t))).toEqual(todos.map(() => "COMPROBANTE_ANULADO"));

      valorDe(await total.devolver("1000.00"));
      const hecha = valorDe(await parcial.devolver("0.01"));
      valorDe(await devolvedor(cobrado)("1000.00"));
      const despues = await pendientes();
      const ocultas = [total.v, parcial.v, mostradorConDevolucion].map((v) => v.ticketId as string);
      expect(new Map([...antes].filter(([t]) => !ocultas.includes(t)))).toEqual(despues);
      expect(despues.has(sin.v.ticketId)).toBe(true);
      expect(despues.has(mostradorConDevolucion.ticketId)).toBe(false);

      // Otra empresa no ve ninguna; la sucursal pedida filtra como siempre.
      const otra = await escenarioFacturable(m);
      expect(
        [...(await pendientes(otra.gerente)).keys()].filter((t) =>
          (todos as readonly string[]).includes(t),
        ),
      ).toEqual([]);
      expect((await pendientes(e.gerente, e.otraSucursal)).size).toBe(0);
      expect((await pendientes(e.gerente, e.sucursal)).has(parcial.v.ticketId)).toBe(false);

      valorDe(
        await m.caja.anularDevolucion(e.gerente, {
          claveDeIdempotencia: claveNueva(),
          devolucionId: hecha.devolucionId,
          motivo: "Se devolvió por error",
        }),
      );
      expect((await pendientes()).get(parcial.v.ticketId)).toBe("COMPROBANTE_ANULADO");
    });

    it("una página no queda vacía habiendo más: las impedidas se saltean y se sigue leyendo", async () => {
      const visible = await anulada();
      const oculta = await anulada();
      valorDe(await oculta.devolver("1.00"));
      let despuesDe: unknown;
      const vistos: string[] = [];
      for (let vuelta = 0; vuelta < 100; vuelta++) {
        const pagina = valorDe(
          await m.consultas.ticketsPendientesDeFacturar(ctx(), {
            limite: 1,
            ...(despuesDe === undefined ? {} : { despuesDe: despuesDe as never }),
          }),
        );
        if (pagina.siguiente !== null) expect(pagina.tickets).toHaveLength(1);
        vistos.push(...pagina.tickets.map((t) => t.ticketId));
        if (pagina.siguiente === null) break;
        despuesDe = pagina.siguiente;
      }
      expect(vistos).toContain(visible.v.ticketId);
      expect(vistos).not.toContain(oculta.v.ticketId);
    });

    it.each([
      ["total", "1000.00"],
      ["parcial", "0.01"],
    ])(
      "mostrador, devolución %s: doble toque y dos cajeros, nadie factura; anulada la devolución, se factura",
      async (_, monto) => {
        await facturarAntesDeCobrar(true);
        const v = await mostrador();
        const devolver = devolvedor(await cobrarEnCaja(v));
        await nota(await autorizada(v.ticketId));
        const hecha = valorDe(await devolver(monto));
        const clave = nuevaClaveDeFactura();
        const juntos = await Promise.all([
          facturar(v.ticketId, clave),
          facturar(v.ticketId, clave),
          facturar(v.ticketId, nuevaClaveDeFactura(), e.administrador),
        ]);
        expect(juntos).toEqual([CON_DEVOLUCION, CON_DEVOLUCION, CON_DEVOLUCION]);
        expect(await m.consultas.ticketParaFacturar(ctx(), { ticketId: v.ticketId })).toEqual(
          CON_DEVOLUCION,
        );
        expect(await documentos(v.ticketId)).toBe(1);
        valorDe(
          await m.caja.anularDevolucion(e.gerente, {
            claveDeIdempotencia: claveNueva(),
            devolucionId: hecha.devolucionId,
            motivo: "Se devolvió por error",
          }),
        );
        valorDe(await facturar(v.ticketId));
        expect(await documentos(v.ticketId)).toBe(2);
      },
    );
  });
});
