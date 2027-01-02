import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { cajaParaVentas, ErrorAlCobrar } from "../../caja/publico";
import type { ErrorDeCotizacion, ErrorDeCotizarConjunto } from "../../catalogo/publico";
import type { ErrorDeCuadre, ErrorAlDecidirCobrar, ErrorDeCobros } from "../dominio/cobranza";
import type { ErrorDeJornadaNoAbierta } from "../../cierre/publico";
import type {
  ErrorDeCierre,
  ErrorDeAnularTicket,
  ErrorDeConfirmacion,
} from "../dominio/decisiones";
import type { ErrorDelFacturador } from "./puertos-de-facturacion";
import type { ErrorDelCargoACuenta } from "./puertos-de-cuenta-corriente";
import type { ErrorDelCargoALaHabitacion } from "./puertos-de-habitacion";
import type { ErrorDelStock, ExistenciaNegativaSinConfirmar } from "./puertos-de-stock";
import type { ErrorDeDepartamento } from "../dominio/departamento";
import type { ErrorDeMotivo } from "../dominio/motivo";
import type { CuentaConAnclaAbierta } from "../persistencia/repositorio-de-servicios";

/** Los errores de devolver el resto de lo cobrado al anular un ticket (VFCP-9): los del puerto de caja, tal como los devuelve (`publico.ts` de caja está en su tope de líneas). */
type ErrorAlDevolverElResto = Extract<
  Awaited<ReturnType<typeof cajaParaVentas.devolverElRestoEnTx>>,
  { ok: false }
>["error"];

/**
 * Los errores con nombre de los comandos de ventas (E4 §3.4 y §3.8). Cada comando devuelve un subconjunto; el contrato público de cada uno
 * es el que documenta su caso de uso. Los de la base (restricciones) se traducen con `ERRORES_DE_VENTAS_POR_RESTRICCION`.
 */
export type ErrorDeVentas =
  /** El ticket cobra una cuota de abono y no se pudo liberar: la salida es avisar a quien administra los abonos. */
  | "TICKET_CON_CUOTA_DE_ABONO"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePersistencia
  | ErrorDeCotizacion
  /** E8: los de la línea de un combo (elección incompleta o inválida, unidad no disponible, alícuotas distintas…). */
  | ErrorDeCotizarConjunto
  | ErrorDeJornadaNoAbierta
  | ErrorDeCierre
  | ErrorDeAnularTicket
  | ErrorDeConfirmacion
  | ErrorDeMotivo
  | ErrorAlCobrar
  /** VFCP-9: anular un ticket COBRADO devuelve el dinero en la misma operación; sus errores son los de caja (sin sesión abierta, caja de otra sucursal, medio inactivo…). */
  | ErrorAlDevolverElResto
  | ErrorAlDecidirCobrar
  | ErrorDeCobros
  | ErrorDeCuadre
  | Readonly<{
      error: "PRECIO_CAMBIO";
      /** Lo que da la cuenta de ahora: la pantalla muestra el total nuevo y pide confirmar de nuevo. */
      totalActual: ImporteJson;
      lineas: readonly Readonly<{ precioUnitario: ImporteJson; importe: ImporteJson }>[];
    }>
  /** E7: otro agregó o quitó algo entre medio: el total de la cuenta ya no es el que vio quien cobra. No se cobra nada. */
  | Readonly<{ error: "TOTAL_CAMBIO"; totalActual: ImporteJson }>
  /** E7: la línea ya se trasladó o anuló (el `UPDATE … WHERE estado = 'VIGENTE'` es el árbitro de «se traslada una sola vez»). */
  | "LINEA_YA_MOVIDA"
  /** E7: se copia una línea que todavía está vigente (quien llama la anula antes) o a otra sucursal. */
  | "LINEA_NO_ANULADA"
  | "LINEA_DE_OTRA_SUCURSAL"
  | "ENTRADA_INVALIDA"
  | "SESION_DE_CAJA_CAMBIO"
  | "CAJA_NO_ENCONTRADA_PARA_COBRAR"
  | Readonly<{ error: "TICKET_YA_COBRADO"; cobranzaId: string }>
  /** E1: el ticket ya tiene un comprobante vigente en fiscal (la pantalla muestra ese comprobante). */
  | Readonly<{ error: "TICKET_YA_FACTURADO"; comprobanteId: string }>
  /** E4 §3.8: el ticket tiene un comprobante vigente en fiscal (también «Confirmando»): no se anula hasta acreditarlo con una nota de crédito. */
  | Readonly<{
      error: "TICKET_CON_COMPROBANTE_VIGENTE";
      comprobanteId: string;
      /** La factura ya tiene nota de crédito por una parte: falta la del resto. */
      acreditadoEnParte?: true;
      restoEnTramite?: string;
    }>
  /** E1: fiscal rechazó facturar (punto de venta, certificado, total, receptor…): `causa` es el error de fiscal ya traducido por la composición. */
  | Readonly<{ error: "FACTURACION_FALLIDA"; causa: ErrorDelFacturador }>
  | "FACTURACION_NO_DISPONIBLE"
  /** E5 (P-3): con stock activo y líneas que descuentan, la sucursal no tiene depósito de venta: el cierre falla cerrado (una venta que pasa sin descontar es un descuadre silencioso). */
  | "STOCK_SIN_DEPOSITO_DE_VENTA"
  /** E5: stock rechazó la salida o la devolución (existencia, depósito, producto…): `causa` es el error de stock ya traducido por la composición. Revierte todo el cierre. */
  | Readonly<{ error: "STOCK_FALLIDO"; causa: ErrorDelStock }>
  /** VFCP-9: la caja solo se pide, y solo se acepta, al anular un ticket COBRADO. */
  | "DEVOLUCION_NO_CORRESPONDE"
  /** DEC-STK-011: con el control de existencia negativa en `AVISAR`, la venta dejaría existencias en negativo y la persona no confirmó. No se escribió nada (ni número, ni ticket, ni cobro, ni stock): se reenvía el mismo pedido confirmando. */
  | ExistenciaNegativaSinConfirmar
  | "TICKET_NO_FACTURABLE"
  | "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR"
  /** 0242: el ticket está incluido en una factura cargada vigente: primero se anula la factura. */
  | "TICKET_EN_FACTURA_CARGADA"
  /** 0275: un cobro del ticket está vinculado a una factura cargada a mano: primero se desvincula. */
  | "COBRO_EN_FACTURA_CARGADA"
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_INVALIDA"
  | "CLAVE_REUTILIZADA"
  | "SUCURSAL_NO_ENCONTRADA"
  | "SUCURSAL_INACTIVA"
  | "ANCLA_INVALIDA"
  | "ANCLA_OCUPADA"
  | "ETIQUETA_INVALIDA"
  /** El departamento que se nombró al abrir la cuenta no existe o está desactivado (`departamentoDeLaCuenta`). */
  | ErrorDeDepartamento
  | "CUENTA_ID_EN_USO"
  /** SAL-SRV: el servicio no existe en la empresa; el mismo id con otra sucursal; dos aperturas a la vez (la única de la base deja pasar a una); y sin servicio abierto no se toman pedidos en el salón (D4). */
  | "SERVICIO_NO_ENCONTRADO"
  | "SERVICIO_ID_EN_USO"
  | "SERVICIO_YA_ABIERTO"
  | "SERVICIO_NO_ABIERTO"
  /** SAL-SRV (D6): una caja de la sucursal se está cerrando; no se abre un servicio nuevo hasta que se cancele o termine el cierre. */
  | "CAJA_EN_CIERRE"
  /** SAL-SRV (D3): cerrar con cuentas de mesa abiertas se rechaza y devuelve cuáles son (la pantalla las muestra). */
  | Readonly<{
      error: "SERVICIO_CON_MESAS_ABIERTAS";
      sucursalId: string;
      mesas: readonly CuentaConAnclaAbierta[];
    }>
  | "CUENTA_NO_ENCONTRADA"
  /** R2 mínimo: el cliente que se carga al cerrar no existe en la empresa, no está activo o no es cliente (un solo motivo: no distingue lo que hay en otra empresa). */
  | "CLIENTE_NO_VALIDO"
  /** CC-2: la cuenta corriente no deja cargar (cliente sin ficha habilitada, suspendido, por encima del límite sin aprobación…): ver `ErrorDelCargoACuenta`. */
  | ErrorDelCargoACuenta
  /** CC-2: sin el puerto de la cuenta corriente, cerrar a nombre de un cliente se rechaza (nace cerrado). */
  | "CUENTA_CORRIENTE_NO_DISPONIBLE"
  /** DEC-RES-101: la habitación no deja cargar (ver `ErrorDelCargoALaHabitacion`). */
  | ErrorDelCargoALaHabitacion
  /** Sin el puerto de la cuenta de la estadía no se carga ni se anula (nace cerrado). */
  | "CARGO_A_HABITACION_NO_DISPONIBLE"
  /** Un ticket cargado a una habitación no se cobra en la caja del bar. */
  | "TICKET_CARGADO_A_HABITACION"
  /** Las notas de crédito aplicadas cubren solo una parte de lo que la anulación desharía: no se anula. */
  | "ANULACION_CON_NOTA_PARCIAL"
  /** La venta tiene una compensación aplicada: primero se anula la compensación. */
  | "ANULACION_DE_VENTA_COMPENSADA"
  /** CC-5: una venta a cuenta de total 0 no existe (un cargo de cero no entra al libro): `venderACuenta` la rechaza antes de abrir nada, con o sin la confirmación de cortesía. */
  | "VENTA_A_CERO_A_CUENTA"
  /** Falta `cortesias.dar` para una línea a $ 0: se distingue para nombrar el permiso en la pantalla (DEC-PAN-138). */
  | "SIN_PERMISO_DE_CORTESIA"
  | "CUENTA_NO_ABIERTA"
  | "UNICO_PLATO_DE_LA_CUENTA"
  | "CUENTA_CERRADA"
  | "LINEA_ID_EN_USO"
  /** 0165: el período del renglón no es válido (fechas que no existen, `desde` después de `hasta`, fuera del rango de la base). */
  | "PERIODO_INVALIDO"
  /** 0165: el encuadre del renglón no tiene la forma permitida (`FORMA_DEL_ENCUADRE`). */
  | "ENCUADRE_INVALIDO"
  /** 0165 (S4 y E6 del brief de servicios con período): un ticket no mezcla renglones con y sin período, ni de encuadres distintos. No se escribió nada. */
  | "TICKET_MIXTO_CON_PERIODO"
  /** 0165, hasta el PR-2 del brief de servicios con período: fiscal todavía no emite servicios con período, así que un ticket con período NO se factura (jamás cae a «productos»). No se escribió nada. */
  | "PERIODO_NO_SOPORTADO"
  /** Ya tuvo una factura anulada con nota de crédito y tiene una devolución: no se factura de nuevo. */
  | "TICKET_CON_DEVOLUCION"
  | "TICKET_CON_DEVOLUCION_SIN_PERMISO"
  | "LINEA_NO_ENCONTRADA"
  | "EJEMPLAR_ID_EN_USO"
  | "PRODUCTO_SIN_PRECIO"
  | "PRECIO_ABIERTO_NO_PERMITIDO"
  | "IMPORTE_INVALIDO"
  | "CANTIDAD_INVALIDA"
  | "TICKET_NO_ENCONTRADO"
  | "INVARIANTE_DE_VENTAS"
  | "ERROR_DE_LA_BASE_NO_TRADUCIDO"
  | Readonly<{ error: "CONFIRMACION_REQUERIDA"; clave: "VENTA_A_CERO" }>;
