import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  cobrarLaDeuda,
  previsualizarLaDeuda,
  type DependenciasDeCobrarDeudaWeb,
} from "../../src/composicion/cobrar-deuda-web";
import type { Conexiones } from "../../src/composicion/conexiones";
import { crearManejadorDeAplicarNotaDeCredito } from "../../src/composicion/notas-de-credito-a-cuenta";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { ajustarPerilla } from "./marcas-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import { cuentaConLinea, nuevoId, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import {
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
  type crearFiscalDePrueba,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

export const pesos = (monto: string) => ({ moneda: "ARS" as const, monto });

/** Lo que las pruebas de volver a facturar una venta a cuenta hacen sobre el mundo ya montado: vender, facturar, anular con nota, cobrar y leer el libro. */
export function apoyoDeRefacturar(
  m: MundoDeVentas,
  e: EscenarioDeFacturacionDeTickets,
  fiscal: ReturnType<typeof crearFiscalDePrueba>,
  cobro: DependenciasDeCobrarDeudaWeb,
) {
  const cliente = async (): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, id],
    );
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [e.empresa, id, claveNueva(), HUELLA, e.gerente.personaId],
    );
    return id;
  };
  /** Una venta de $ 1000 cargada a la cuenta. */
  const venta = async (deQuien?: string) => {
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

  const facturar = (ticketId: string, clave = nuevaClaveDeFactura(), persona = e.gerente) =>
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
  const autorizada = async (ticketId: string): Promise<string> => {
    const f = valorDe(await facturar(ticketId));
    await fiscal.autorizar(e, f.comprobanteId);
    return f.comprobanteId;
  };
  /** La nota de crédito autorizada por ARCA, sin aplicar todavía a la cuenta. */
  const nota = async (facturaId: string, monto = "1000.00") => {
    const id = await fiscal.notaDeCredito(e, facturaId, monto);
    await fiscal.autorizar(e, id);
    return id;
  };
  /** El trabajo real que aplica la nota a la cuenta. */
  const aplicar = async (comprobanteId: string) => {
    const manejador = crearManejadorDeAplicarNotaDeCredito({
      transaccionesDeApp: () => m.entorno,
    } as unknown as Conexiones);
    return manejador(
      { empresaId: e.empresa, datos: { comprobanteId } } as never,
      fiscal.reloj.ahora(),
    );
  };
  /** Factura, la anula entera con su nota y la nota llega a la cuenta. */
  const facturarYAnular = async (ticketId: string) => {
    const id = await nota(await autorizada(ticketId));
    expect(await aplicar(id)).toMatchObject({ tipo: "HECHO" });
    return id;
  };

  const pagar = async (clienteId: string, monto: string) => {
    const caja = await m.cajaAbierta(e);
    const vista = await previsualizarLaDeuda(cobro, e.operador, { clienteId, monto });
    if (!vista.ok) throw new Error(`sin vista previa: ${JSON.stringify(vista.error)}`);
    return cobrarLaDeuda(cobro, e.operador, {
      esperado: vista.dato.imputaciones.map((i) => ({
        cargoId: i.cargoId,
        monto: i.importe.monto,
      })),
      claveIdempotencia: claveNueva(),
      clienteId,
      cajaId: caja.cajaId,
      cobros: [{ medioDePagoId: caja.medios.EFECTIVO as string, cuentaDeCobroId: null, monto }],
    });
  };
  const cobrarEnCaja = async (v: { ticketId: string; ejemplarId: string }) => {
    const caja = await m.cajaAbierta(e);
    const efectivo = caja.medios.EFECTIVO as string;
    valorDe(
      await m.casos.cobrar(e.gerente, {
        claveIdempotencia: claveNueva(),
        ticketId: v.ticketId,
        ejemplarId: v.ejemplarId,
        cajaId: caja.cajaId,
        cobros: [{ medioDePagoId: efectivo, cuentaDeCobroId: null, importe: pesos("1000.00") }],
      }),
    );
    const [k] = await m.filas<{ id: string }>(
      "select id from cobranza_de_ticket where ticket_id = $1",
      [v.ticketId],
    );
    return { caja, efectivo, cobranzaId: k?.id as string };
  };

  const saldoDe = async (clienteId: string) =>
    (
      await m.filas<{ s: string }>(
        "select coalesce(sum(importe), 0)::numeric(18,2)::text as s from asiento_de_saldo where parte_id = $1 and sentido = 'A_COBRAR'",
        [clienteId],
      )
    )[0]?.s;
  const cargoDe = async (ticketId: string): Promise<string> =>
    (
      await m.filas<{ id: string }>(
        "select id from asiento_de_saldo where origen_tipo = 'ventas.ticket' and origen_id = $1 and naturaleza = 'ORIGINAL'",
        [ticketId],
      )
    )[0]?.id as string;
  const pendienteDe = async (ticketId: string) =>
    (
      await m.filas<{ p: string }>(
        "select (tope - importe_imputado)::numeric(18,2)::text as p from saldo_de_asiento where asiento_id = $1",
        [await cargoDe(ticketId)],
      )
    )[0]?.p;
  const escrito = async (clienteId: string, ticketId: string) => ({
    asientos: await m.contar("select count(*) as n from asiento_de_saldo where parte_id = $1", [
      clienteId,
    ]),
    documentos: await m.contar(
      "select count(*) as n from documento_de_ticket where ticket_id = $1",
      [ticketId],
    ),
  });
  const reaperturas = (ticketId: string) =>
    m.contar(
      "select count(*) as n from auditoria_empresa where accion = 'cuenta_corriente.deuda_reabierta' and entidad_id = $1",
      [ticketId],
    );

  return {
    cliente,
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
  };
}
