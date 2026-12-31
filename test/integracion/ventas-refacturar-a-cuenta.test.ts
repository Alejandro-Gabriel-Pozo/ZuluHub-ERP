import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import pg from "pg";
import { type DependenciasDeCobrarDeudaWeb } from "../../src/composicion/cobrar-deuda-web";
import {
  crearCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
} from "../../src/composicion/cobranza-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { armarPiezasDeNotasEnTx } from "../../src/composicion/piezas-de-notas";
import { imputarEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import type { Transacciones } from "../../src/puertos/transacciones";
import { apoyoDeRefacturar, pesos } from "./ventas-refacturar-apoyo";
import { claveNueva } from "./caja-apoyo";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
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
 * Volver a facturar un ticket cargado a la cuenta después de anular su factura con nota de crédito, con los casos de uso, el trabajo de la nota, el libro y la base reales. La deuda se vuelve a cargar una sola
 * vez, lo ya cobrado queda aplicado y la nota vieja no puede borrar la deuda de la factura nueva. Previene: un ticket facturado que figura saldado sin haberse cobrado.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

type Apoyo = ReturnType<typeof apoyoDeRefacturar>;

describe.skipIf(base === null)("ventas: volver a facturar una venta a cuenta", () => {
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
  let pagar: Apoyo["pagar"];
  let cobrarEnCaja: Apoyo["cobrarEnCaja"];
  let saldoDe: Apoyo["saldoDe"];
  let cargoDe: Apoyo["cargoDe"];
  let pendienteDe: Apoyo["pendienteDe"];
  let escrito: Apoyo["escrito"];
  let reaperturas: Apoyo["reaperturas"];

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
      pagar,
      cobrarEnCaja,
      saldoDe,
      cargoDe,
      pendienteDe,
      escrito,
      reaperturas,
    } = apoyoDeRefacturar(m, e, fiscal, cobro));
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  const ars = (monto: string) => importeDesdeTexto(ARS, monto);

  it("sin pagos: la deuda vuelve entera y repetir el mismo intento no la duplica", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    await facturarYAnular(ticketId);
    expect(await saldoDe(clienteId)).toBe("0.00");

    const clave = nuevaClaveDeFactura();
    valorDe(await facturar(ticketId, clave));
    const despues = await escrito(clienteId, ticketId);
    expect(valorDe(await facturar(ticketId, clave)).yaExistia).toBe(true);
    expect(await escrito(clienteId, ticketId)).toEqual(despues);
    expect([await saldoDe(clienteId), await pendienteDe(ticketId)]).toEqual(["1000.00", "1000.00"]);
    expect(await reaperturas(ticketId)).toBe(1);
  });

  it.each([
    ["400.00", "600.00"],
    ["50.00", "950.00"],
  ])(
    "con $ %s cobrados y la opción apagada: la factura nueva queda debiendo $ %s, sin saldo a favor suelto",
    async (cobrado, falta) => {
      await facturarAntesDeCobrar(true);
      const { clienteId, ticketId } = await venta();
      expect((await pagar(clienteId, cobrado)).ok).toBe(true);
      await facturarYAnular(ticketId);
      expect(await saldoDe(clienteId)).toBe(`-${cobrado}`);
      await facturarAntesDeCobrar(false);

      valorDe(await facturar(ticketId));
      expect([await saldoDe(clienteId), await pendienteDe(ticketId)]).toEqual([falta, falta]);
    },
  );

  it("si la nota todavía no llegó a la cuenta, al llegar tarde no borra la deuda de la factura nueva", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    const vieja = await nota(await autorizada(ticketId));
    valorDe(await facturar(ticketId));
    expect(await aplicar(vieja)).toMatchObject({ tipo: "HECHO" });
    expect(await aplicar(vieja)).toMatchObject({ tipo: "HECHO" });
    expect([await saldoDe(clienteId), await pendienteDe(ticketId)]).toEqual(["1000.00", "1000.00"]);
    const [marca] = await m.filas<{ motivo_sin_efecto: string }>(
      "select motivo_sin_efecto from nota_de_credito_aplicada_a_cuenta where comprobante_id = $1",
      [vieja],
    );
    expect(marca?.motivo_sin_efecto).toBe("FACTURA_REEMPLAZADA");
  });

  it("sin el permiso de facturar sin cobrar no se escribe nada: ni deuda ni factura", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    await facturarYAnular(ticketId);
    const antes = await escrito(clienteId, ticketId);
    expect(await facturar(ticketId, nuevaClaveDeFactura(), e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR",
    });
    expect(await escrito(clienteId, ticketId)).toEqual(antes);
    expect(await saldoDe(clienteId)).toBe("0.00");
    expect(await reaperturas(ticketId)).toBe(0);
  });

  it("con la opción apagada y sin pagos sigue sin poder facturarse", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    await facturarYAnular(ticketId);
    await facturarAntesDeCobrar(false);
    const antes = await escrito(clienteId, ticketId);
    expect(await facturar(ticketId)).toEqual({ ok: false, error: "TICKET_NO_FACTURABLE" });
    expect(await escrito(clienteId, ticketId)).toEqual(antes);
  });

  it("doble toque a la vez y dos personas a la vez: una factura y una sola deuda", async () => {
    await facturarAntesDeCobrar(true);
    for (const mismaClave of [true, false, true, false]) {
      const { clienteId, ticketId } = await venta();
      await facturarYAnular(ticketId);
      const clave = nuevaClaveDeFactura();
      m.armarBarrera(2);
      const dos = await Promise.all([
        facturar(ticketId, clave),
        facturar(ticketId, mismaClave ? clave : nuevaClaveDeFactura(), e.administrador),
      ]).finally(m.soltarBarrera);
      expect(dos.some((r) => r.ok)).toBe(true);
      expect(await saldoDe(clienteId)).toBe("1000.00");
      expect(await reaperturas(ticketId)).toBe(1);
      expect((await escrito(clienteId, ticketId)).documentos).toBe(2);
    }
  });

  it("tres vueltas de factura, nota y factura nueva: cierra al centavo", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    expect((await pagar(clienteId, "333.33")).ok).toBe(true);
    for (let vuelta = 0; vuelta < 3; vuelta++) await facturarYAnular(ticketId);
    valorDe(await facturar(ticketId));
    expect([await saldoDe(clienteId), await pendienteDe(ticketId)]).toEqual(["666.67", "666.67"]);
  });

  it("una nota parcial no deja facturar de nuevo; dos parciales que suman el total, sí", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    const factura = await autorizada(ticketId);
    await aplicar(await nota(factura, "400.00"));
    expect(await facturar(ticketId)).toMatchObject({
      ok: false,
      error: { error: "TICKET_YA_FACTURADO" },
    });
    expect(await saldoDe(clienteId)).toBe("600.00");
    await aplicar(await nota(factura, "600.00"));
    valorDe(await facturar(ticketId));
    expect([await saldoDe(clienteId), await pendienteDe(ticketId)]).toEqual(["1000.00", "1000.00"]);
  });

  it("el saldo a favor de la nota ya usado en otra venta: esa vuelve a deberlo, y queda quién, cuándo y por qué nota", async () => {
    await facturarAntesDeCobrar(true);
    const a = await venta();
    expect((await pagar(a.clienteId, "400.00")).ok).toBe(true);
    const notaId = await facturarYAnular(a.ticketId);
    const b = await venta(a.clienteId);
    const [favor] = await m.filas<{ id: string }>(
      "select excedente_asiento_id as id from nota_de_credito_aplicada_a_cuenta where comprobante_id = $1",
      [notaId],
    );
    const cargoB = await cargoDe(b.ticketId);
    valorDe(
      await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) =>
        imputarEnTx(tx as unknown as TxDeApp, e.gerente, {
          saldanteId: favor?.id as string,
          repartos: [{ saldadoId: cargoB, importe: ars("400.00") }],
          clave: randomUUID(),
        }),
      ),
    );
    expect(await pendienteDe(b.ticketId)).toBe("600.00");

    valorDe(await facturar(a.ticketId, nuevaClaveDeFactura(), e.administrador));
    expect([await pendienteDe(a.ticketId), await pendienteDe(b.ticketId)]).toEqual([
      "600.00",
      "1000.00",
    ]);
    expect(await saldoDe(a.clienteId)).toBe("1600.00");
    const [rastro] = await m.filas<{ quien: string; cuando: Date; nota: string }>(
      "select registrado_por as quien, registrado_en as cuando, origen_id::text as nota from asiento_de_saldo where anula_a = $1",
      [favor?.id],
    );
    expect(rastro).toMatchObject({ quien: e.administrador.personaId, nota: notaId });
    expect(rastro?.cuando).toBeInstanceOf(Date);
  });

  it("cobrar la cuenta a la vez que se vuelve a facturar: no se traba y la plata cierra", async () => {
    await facturarAntesDeCobrar(true);
    for (let ronda = 0; ronda < 4; ronda++) {
      const { clienteId, ticketId } = await venta();
      expect((await pagar(clienteId, "400.00")).ok).toBe(true);
      await facturarYAnular(ticketId);
      const otra = await venta(clienteId);
      m.armarBarrera(2);
      const [emision, pago] = await Promise.all([
        facturar(ticketId),
        pagar(clienteId, "100.00"),
      ]).finally(m.soltarBarrera);
      expect(emision.ok, JSON.stringify(emision)).toBe(true);
      // Las dos ventas de $ 1000 menos los $ 400 ya cobrados y, si entró, los $ 100.
      expect(await saldoDe(clienteId)).toBe(pago.ok ? "1500.00" : "1600.00");
      expect(await reaperturas(ticketId)).toBe(1);
      expect(await pendienteDe(otra.ticketId)).not.toBeUndefined();
    }
  });

  it("el trabajo de la nota a la vez que se vuelve a facturar: gane quien gane, debe $ 1000", async () => {
    await facturarAntesDeCobrar(true);
    for (let ronda = 0; ronda < 6; ronda++) {
      const { clienteId, ticketId } = await venta();
      const vieja = await nota(await autorizada(ticketId));
      const [emision] = await Promise.all([facturar(ticketId), aplicar(vieja)]);
      expect(emision.ok, JSON.stringify(emision)).toBe(true);
      expect(await aplicar(vieja)).toMatchObject({ tipo: "HECHO" });
      expect(await saldoDe(clienteId), `ronda ${String(ronda)}`).toBe("1000.00");
    }
  });

  it("anular la venta después de volver a facturar y anular esa factura: queda a favor solo lo cobrado", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId, ejemplarId } = await venta();
    expect((await pagar(clienteId, "400.00")).ok).toBe(true);
    await facturarYAnular(ticketId);
    await facturarYAnular(ticketId);
    valorDe(
      await m.casos.anularTicket(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: claveNueva(),
        ticketId,
        ejemplarBaseId: ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Se cargó mal",
      }),
    );
    expect(await saldoDe(clienteId)).toBe("-400.00");
  });

  it("cobrada en la caja: facturar de nuevo no habilita devolver la plata con la nota vieja", async () => {
    await facturarAntesDeCobrar(true);
    const v = await venta();
    const { caja, efectivo, cobranzaId } = await cobrarEnCaja(v);
    await facturarYAnular(v.ticketId);
    valorDe(await facturar(v.ticketId));
    expect([await saldoDe(v.clienteId), await pendienteDe(v.ticketId)]).toEqual(["0.00", "0.00"]);
    const devolucion = await m.caja.devolverDinero(e.gerente, {
      claveDeIdempotencia: claveNueva(),
      cajaId: caja.cajaId,
      cobranzaId,
      motivo: "Producto en mal estado",
      lineas: [{ medioDePagoId: efectivo, cuentaDeCobroId: null, importe: pesos("1000.00") }],
    });
    expect(devolucion).toMatchObject({
      ok: false,
      error: { error: "DEVOLUCION_SUPERA_EL_TOPE" },
    });
  });

  it("otra empresa no factura el ticket ni le reabre la deuda", async () => {
    await facturarAntesDeCobrar(true);
    const otra = await escenarioFacturable(m);
    const { clienteId, ticketId } = await venta();
    await facturarYAnular(ticketId);
    const antes = await escrito(clienteId, ticketId);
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
    expect(await escrito(clienteId, ticketId)).toEqual(antes);
  });

  it("toma la ficha del cliente antes que el cargo: con la ficha ocupada, espera sin tener el cargo (el orden de cobrar a cuenta)", async () => {
    await facturarAntesDeCobrar(true);
    const { clienteId, ticketId } = await venta();
    await facturarYAnular(ticketId);
    const cargo = await cargoDe(ticketId);
    const ocupante = new pg.Client({ connectionString: m.propia.base.dueno });
    await ocupante.connect();
    try {
      await ocupante.query("begin");
      await ocupante.query("select 1 from cuenta_del_cliente where parte_id = $1 for update", [
        clienteId,
      ]);
      let termino = false;
      const emision = facturar(ticketId).then((r) => {
        termino = true;
        return r;
      });
      await new Promise((resolver) => setTimeout(resolver, 1_500));
      expect(termino).toBe(false);
      // Quien cobra a cuenta toma ahora el cargo: está libre, no hay cruce posible.
      await ocupante.query(
        "select 1 from saldo_de_asiento where asiento_id = $1 for update nowait",
        [cargo],
      );
      await ocupante.query("commit");
      expect((await emision).ok).toBe(true);
    } finally {
      await ocupante.end();
    }
  });

  it("cobrar el ticket en la caja a la vez que se vuelve a facturar: queda una sola deuda y se cobra una sola vez", async () => {
    await facturarAntesDeCobrar(true);
    for (let ronda = 0; ronda < 4; ronda++) {
      const v = await venta();
      await facturarYAnular(v.ticketId);
      m.armarBarrera(2);
      const [emision, cobranza] = await Promise.all([
        facturar(v.ticketId),
        // Antes de reabrir la deuda el cargo figura saldado por la nota: ese cobro se rechaza entero.
        cobrarEnCaja(v).then(
          () => true,
          () => false,
        ),
      ]).finally(m.soltarBarrera);
      expect(emision.ok, JSON.stringify(emision)).toBe(true);
      expect([await saldoDe(v.clienteId), await pendienteDe(v.ticketId)]).toEqual(
        cobranza ? ["0.00", "0.00"] : ["1000.00", "1000.00"],
      );
    }
  });
});
