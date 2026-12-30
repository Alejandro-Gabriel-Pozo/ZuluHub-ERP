import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { DiccionarioResuelto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { PuntoParaEmitir } from "./modelo-de-emision";
import type { EstadiaParaFacturar } from "./modelo-de-factura-de-estadia";
import type { PedidoDeEmision } from "./pedido-de-emision";
import type { DirectorioParaLaCuenta } from "./useACuentaDeLaFactura.cliente";
import type { EmitirLaFactura } from "./useEnvioDeLaEmision.cliente";

/** Lo que viaja al facturar: la selección, el punto de venta, el receptor y la condición. Ningún importe: los pone el servidor desde la cuenta. */
export type PedidoDeFacturaDeEstadia = Readonly<{
  estadiaId: string;
  puntoDeVentaId: string;
  receptor: PedidoDeEmision["receptor"];
  condicionDeVenta: readonly string[];
  noches: readonly string[];
  consumos: readonly string[];
  /** Se confirmó sacar al cliente que la factura proponía. */
  sinElClientePropuesto?: true;
  /** A quién del directorio va la deuda (a cuenta corriente), y cuánto si no hay cobros que descontar. */
  receptorParteId?: string;
  importeACuenta?: string;
}>;

export type PropsDePantallaDeFacturarEstadia = Readonly<{
  estadiaId: string;
  /** La cuenta de la estadía: adonde se vuelve si no hubo factura porque la seña cubrió todo. */
  cuenta: string;
  /** La vista previa de todo lo pendiente. */
  estadia: EstadiaParaFacturar;
  discriminaIva: boolean;
  puntosDeVenta: readonly PuntoParaEmitir[];
  /** La vista previa de lo elegido: el servidor arma los renglones y el total. */
  verVista: (entrada: unknown) => Promise<Respuesta<EstadiaParaFacturar>>;
  emitir: EmitirLaFactura<string | null>;
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number;
  diccionario?: DiccionarioResuelto;
  /** `null` u omitido: la empresa no carga las facturas a cuenta corriente. */
  directorio?: DirectorioParaLaCuenta | null;
}>;
