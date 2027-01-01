import { valorDePerilla } from "../capacidades/planes/derechos";
import { REGLAS_DE_EMPRESA, type ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  cargarComprobanteACuentaEnTx,
  revertirCargoDeComprobanteEnTx,
  type TxDeComprobanteACuenta,
} from "../modulos/cuenta_corriente/publico";
import type { CuentaDelComprobante, ErrorDelCargo } from "../modulos/venta_sin_emision/publico";
import { importeATexto, importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import { corteDeFacturas } from "../modulos/cuenta_corriente/publico";
import type { LecturaDeDerechosDeUso } from "../puertos/derechos-de-uso";

/**
 * El cargo en cuenta corriente de una factura cargada a mano (0242), sobre la MISMA transacción del comprobante. Respeta la MISMA llave que las emitidas por el sistema (0209): solo con la perilla
 * `cargar_facturas_cargadas_a_cuenta` (propia: la de las emitidas no la enciende) encendida y desde su corte (acá, por la fecha del comprobante). Apagada, todo sigue igual que antes: sin cargo y sin exigir cuenta. La reversa no mira la perilla: lo
 * que se cargó se revierte aunque después se apague. Chequeo: `test/integracion/comprobante-cargado-a-cuenta.test.ts`.
 */
export type PiezasDelCargoDeComprobante = TxDeComprobanteACuenta &
  Readonly<{ derechos: LecturaDeDerechosDeUso }>;

/** Lo que la transacción de la aplicación suma para los comprobantes cargados. */
export type ConCuenta = Readonly<{ cuentaDelComprobante: CuentaDelComprobante }>;

/** Suma a las piezas de una transacción el cargo de sus comprobantes cargados (usa esas mismas piezas). */
export const sumarCuentaDelComprobante = <P extends PiezasDelCargoDeComprobante>(
  piezas: P,
): P & ConCuenta => ({
  ...piezas,
  cuentaDelComprobante: armarCuentaDelComprobante(piezas, REGLAS_DE_EMPRESA),
});

const DE_LA_CARGA = [
  "CLIENTE_SIN_CUENTA_HABILITADA",
  "CUENTA_SUSPENDIDA",
  "FALTA_ELEGIR_TICKETS",
  "TICKET_NO_DISPONIBLE",
  "FACTURA_MENOR_QUE_TICKETS",
] as const;

/** Un motivo del guard pasa tal cual; lo demás que el libro rechace no tiene texto: sale como «no se asentó». */
const comoErrorDelCargo = (e: unknown): ErrorDelCargo => {
  if (typeof e === "string") {
    const propio = DE_LA_CARGA.find((x) => x === e);
    if (propio !== undefined) return propio;
    if (e === "CARGO_CON_COBRANZAS" || e === "SUCURSAL_FUERA_DE_ALCANCE") return e;
    if (e === "SIN_PERMISO" || e.startsWith("MODULO_")) return e as MotivoDeRechazo;
    return "CARGO_NO_ASENTADO";
  }
  return e as MotivoDeRechazo;
};

async function laEmpresaCarga(
  piezas: PiezasDelCargoDeComprobante,
  contexto: ContextoOperativo,
  fecha: FechaCivil,
): Promise<boolean> {
  const derechos = await piezas.derechos.deLaEmpresa(contexto);
  const encendida = valorDePerilla(derechos, "cargar_facturas_cargadas_a_cuenta");
  const corteBruto = valorDePerilla(derechos, "corte_de_cargo_de_facturas");
  if (encendida.tipo !== "INTERRUPTOR" || !encendida.encendida || corteBruto.tipo !== "LIMITE") {
    return false;
  }
  const corte = corteDeFacturas(corteBruto.limite);
  return corte !== null && fecha >= corte.toISOString().slice(0, 10);
}

export function armarCuentaDelComprobante(
  piezas: PiezasDelCargoDeComprobante,
  reglas: ReglasDeEmpresa,
): CuentaDelComprobante {
  return {
    async alQuedarRegistrado(contexto, c, tickets) {
      if (c.clase !== "FACTURA" || !c.aCuenta || c.clienteId === null) return ok(null);
      const fecha = fechaCivilDesdeTexto(c.fechaDelComprobante);
      // La fecha ya se validó al cargar el comprobante: que no se lea es un defecto.
      if (!fecha.ok) throw new Error("la fecha del comprobante no se puede leer");
      // Sin cargo no hay dónde incluir tickets: pedirlo igual no se ignora en silencio.
      if (!(await laEmpresaCarga(piezas, contexto, fecha.valor))) {
        return tickets?.eleccion === "INCLUYE" ? err("TICKET_NO_DISPONIBLE") : ok(null);
      }
      let vencimiento: FechaCivil | null = null;
      if (c.fechaDeVencimientoDePago !== null) {
        const leido = fechaCivilDesdeTexto(c.fechaDeVencimientoDePago);
        if (!leido.ok) throw new Error("el vencimiento del comprobante no se puede leer");
        vencimiento = leido.valor;
      }
      const r = await cargarComprobanteACuentaEnTx(piezas, contexto, reglas, {
        comprobanteId: c.id,
        clienteId: c.clienteId,
        total: importeDesdeTexto(ARS, c.total),
        sucursalId: c.sucursalId,
        fechaDelComprobante: fecha.valor,
        vencimientoDePago: vencimiento,
        tickets,
      });
      return r.ok ? r : err(comoErrorDelCargo(r.error));
    },

    async ticketsParaIncluir(contexto, pedido) {
      const fecha = fechaCivilDesdeTexto(pedido.fecha);
      if (!fecha.ok || !(await laEmpresaCarga(piezas, contexto, fecha.valor))) return [];
      const tickets = await piezas.comprobantesACuenta.ticketsSinFacturar(
        contexto.empresaId,
        pedido.clienteId,
        pedido.sucursalId,
        pedido.exceptoComprobanteId,
      );
      return tickets.map((t) => ({
        id: t.ticketId,
        numero: t.numero,
        fecha: t.fecha,
        importe: importeATexto(t.importe),
      }));
    },

    async estaEnLaCuenta(contexto, comprobanteId) {
      return (await piezas.comprobantesACuenta.marcaDe(contexto.empresaId, comprobanteId)) !== null;
    },

    ticketsIncluidos(contexto, comprobanteId) {
      return piezas.comprobantesACuenta.ticketsIncluidos(contexto.empresaId, comprobanteId);
    },

    async alAnular(contexto, comprobanteId) {
      const r = await revertirCargoDeComprobanteEnTx(piezas, contexto, comprobanteId);
      return r.ok ? r : err(comoErrorDelCargo(r.error));
    },
  };
}
