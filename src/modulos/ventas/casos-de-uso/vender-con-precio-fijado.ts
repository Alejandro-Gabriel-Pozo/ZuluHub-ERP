import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { sucursalId, type PersonaId } from "../../../primitivas/identificadores/marca";
import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import { cuadrarCobros, normalizarCobros } from "../dominio/cobranza";
import { cuentaId } from "../dominio/identificadores";
import { abrirCuentaEnTx } from "./abrir-cuenta";
import { agregarLineaEnTx } from "./agregar-linea";
import {
  cajaParaCobrar,
  cerrarYCobrarCuenta,
  ventaYaHecha,
  type PedidoDeCobro,
  type SalidaDeVenderYCobrar,
} from "./cerrar-y-cobrar";
import { exigirAlcance, exigirClave, exigirJornadaAbierta, exigirUuid } from "./comun";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import type { StockDeVentas } from "./puertos-de-stock";

export type PedidoConPrecioFijado = PedidoDeCobro &
  Readonly<{
    cuentaId: string;
    lineaId: string;
    sucursalId: string;
    productoId: string;
    /** El importe de la única unidad que se vende, decidido por el servidor (texto decimal). NUNCA del pedido del cliente. */
    importe: string;
  }>;

/**
 * Vender UNA unidad a un precio que fija el servidor y cobrarla, en la transacción de quien llama (hoy solo `abonos`, para cobrar una cuota; lo fija `precio-fijado-solo-abonos.test.ts`). Son las MISMAS
 * funciones de `venderYCobrar` (abrir, agregar, cerrar, cobrar), con su caja, su jornada y su stock. Quien llama ya exigió el guard (las cuatro acciones de la venta) y que la empresa opere.
 * Repetición: la cuenta ya tiene ticket → se devuelve lo hecho (`yaExistia`), nunca una segunda venta.
 */
export async function venderConPrecioFijadoEnTx(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  pedido: PedidoConPrecioFijado,
  stock: StockDeVentas<TxDeVentas> | undefined,
): Promise<Resultado<SalidaDeVenderYCobrar, ErrorDeVentas>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(
    pedido.cuentaId,
    pedido.lineaId,
    pedido.ejemplarId,
    pedido.sucursalId,
    pedido.productoId,
    pedido.cobro.cajaId,
  );
  if (!ids.ok) return ids;
  const clave = exigirClave(pedido.claveIdempotencia);
  if (!clave.ok) return clave;
  const sucursal = sucursalId(pedido.sucursalId);
  const alcance = await exigirAlcance(tx, contexto, sucursal);
  if (!alcance.ok) return alcance;

  const existente = await tx.tickets.obtenerPorCuenta(empresaId, cuentaId(pedido.cuentaId));
  if (existente !== null) return ventaYaHecha(tx, contexto, persona, pedido, existente);

  const caja = await cajaParaCobrar(tx, contexto, pedido.sucursalId, pedido.cobro.cajaId);
  if (!caja.ok) return caja;
  const opciones = {
    jornada: caja.valor.fechaDeNegocio,
    sesionDeCajaId: caja.valor.sesionId,
    stock,
    precioFijado: precioUnitarioDesdeTexto(pedido.importe),
  };
  const jornada = await exigirJornadaAbierta(tx, contexto, sucursal, opciones.jornada);
  if (!jornada.ok) return jornada;
  const cobros = normalizarCobros(pedido.cobro.cobros);
  if (!cobros.ok) return cobros;
  const cuadra = cuadrarCobros(importeDesdeTexto(ARS, pedido.importe), cobros.valor);
  if (!cuadra.ok) return cuadra;

  const abierta = await abrirCuentaEnTx(
    tx,
    contexto,
    persona,
    { cuentaId: pedido.cuentaId, sucursalId: pedido.sucursalId },
    opciones,
  );
  if (!abierta.ok) return abierta;
  const agregada = await agregarLineaEnTx(
    tx,
    contexto,
    persona,
    {
      cuentaId: pedido.cuentaId,
      lineaId: pedido.lineaId,
      productoId: pedido.productoId,
      opcionIds: [],
      cantidad: "1",
    },
    opciones,
  );
  if (!agregada.ok) return agregada;
  return cerrarYCobrarCuenta(tx, contexto, persona, { ...pedido, esCortesia: false }, opciones);
}
