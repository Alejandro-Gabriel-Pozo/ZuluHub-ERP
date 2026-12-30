import type { AvisoDeCbu } from "../proveedor/AvisoDeCbuFaltante";
import type { Respuesta } from "../../../../../../src/capacidades/experiencia/respuesta";
import type { FacturaCotizada } from "./modelo-de-factura";
import type { TextosDeNuevaCompra } from "./textos-de-nueva-compra";
import type { AltaDeProducto, CrearProductoDeLaCompra } from "./AltaDeProductoEnLaCompra.cliente";
import type { AgregarProveedor } from "./HojaDeNuevoProveedor.cliente";
import type { RegistrarLaCompra } from "./useEnvioDeLaCompra.cliente";
import type {
  ProveedoresParaElegir,
  ProductosParaElegir,
  CompraCotizada,
  ContraLaOrden,
} from "./modelo-de-nueva-compra";
import type { AccionesDePuntoDeVenta } from "../SelectorDePuntoDeVenta.cliente";

/** Lo que recibe «Nueva compra» (y «Recibir», la misma pantalla). Aparte de la pantalla para que esta no pase el tope de líneas. */
export type PropsDePantallaDeNuevaCompra = Readonly<{
  /** 0281: avisa si el proveedor elegido no tiene CBU cargado. */
  avisoDeCbu?: AvisoDeCbu | null | undefined;
  textos: TextosDeNuevaCompra;
  /** El día de hoy en Argentina (`AAAA-MM-DD`, lo calcula el servidor): con él se precarga el período cuando la fecha de la factura es de un mes anterior. */
  hoy: string;
  /** Los puntos de venta del proveedor: se elige uno de su ficha o se da de alta otro. */
  puntosDeVenta: AccionesDePuntoDeVenta;
  /** Las acciones del servidor (la página pasa las de `acciones-de-comprar.ts`). */
  buscarProductos: (texto: string) => Promise<Respuesta<ProductosParaElegir>>;
  buscarProveedores: (texto: string) => Promise<Respuesta<ProveedoresParaElegir>>;
  cotizar: (renglones: unknown) => Promise<Respuesta<CompraCotizada>>;
  /** Las cuentas de la factura que hace el servidor con lo escrito (solo «Con factura»). */
  cotizarFactura?: (factura: unknown) => Promise<Respuesta<FacturaCotizada>>;
  registrar: RegistrarLaCompra;
  agregarProveedor: AgregarProveedor;
  /** La empresa compra «Con factura»: lo dice el servidor (`nivelParaComprar`); la pantalla dibuja el bloque de la factura y no guarda sin ella. */
  conFactura?: boolean;
  /** La persona puede dar de alta un proveedor (`partes.crear`): sin permiso no hay botón. Lo lee el servidor; el alta vuelve a pedir el permiso. */
  puedeAgregarProveedor: boolean;
  /** «Nuevo producto» (DEC-COM-210): solo si el servidor dice que la persona puede crear productos; sin esto no hay botón. «Recibir» no lo ofrece. */
  altaDeProducto?: AltaDeProducto | null;
  crearProducto?: CrearProductoDeLaCompra;
  puedeIrADatosFiscales?: boolean;
  /** Los depósitos de uso normal y activos de la sucursal, SOLO si hay más de uno (con uno, el servidor lo toma). */
  depositos: readonly Readonly<{ id: string; nombre: string }>[];
  /**
   * «Recibir» (Compras 4, recepción separada; maqueta `compra-recibir.html`): el mismo formulario SIN precio, sin factura, sin cotización y sin depósito (se elige al confirmar), con el botón «Recibir»,
   * que al terminar abre el detalle de la recepción. Por defecto es «Nueva compra».
   */
  modo?: "COMPRA" | "RECEPCION";
  /** «Recibir contra una orden» (N4, con `modo="RECEPCION"`): proveedor fijo y renglones con lo que falta recibir; lo recibido de más o de menos lo decide el servidor. */
  contraOrden?: ContraLaOrden;
  /** Adónde va al terminar. Por defecto, una navegación completa a la ficha de la compra. */
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaLecturaMs?: number | undefined;
}>;
