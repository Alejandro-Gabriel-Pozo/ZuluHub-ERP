import type { DependenciasDeConsultasDeCompras } from "../casos-de-uso/contrato";
import {
  anticiposSinFacturaAplicadaDentro,
  facturasAbiertasDelProveedorDentro,
  pagosDeUnProveedorDentro,
  retencionesConDatosIncompletosDentro,
  type AnticipoSinAplicar,
  type FacturaAbiertaDelProveedor,
  type EntradaDeRetencionesIncompletas,
  type PagoACuentaDeUnProveedor,
  type PaginaDeRetencionesIncompletas,
} from "../casos-de-uso/lectura-de-pagos-a-cuenta";
import {
  aplicacionesAlComprobanteDentro,
  type AplicacionAlComprobante,
  type AplicacionesDelComprobante,
} from "../casos-de-uso/lectura-de-aplicaciones";
import { type Lector, type RDeConsulta } from "./comun";

export type {
  AnticipoSinAplicar,
  AplicacionAlComprobante,
  AplicacionesDelComprobante,
  FacturaAbiertaDelProveedor,
  EntradaDeRetencionesIncompletas,
  PagoACuentaDeUnProveedor,
  PaginaDeRetencionesIncompletas,
};

const ACCION = ["comprobantes_de_proveedor.pagar"] as const;

export function armarConsultasDePagosACuenta(
  leer: Lector,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
) {
  return {
    /** Las facturas y gastos de un proveedor con algo pendiente, dentro del alcance, de la que vence primero a la última. Guard `comprobantes_de_proveedor.pagar`. */
    facturasAbiertasDelProveedor(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<RDeConsulta<readonly FacturaAbiertaDelProveedor[]>> {
      return leer(contexto, ACCION, (tx) =>
        facturasAbiertasDelProveedorDentro(tx, contexto, entrada, libro),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los saldos a favor abiertos de los anticipos (de un proveedor o de todos), del más antiguo al más nuevo. Guard `comprobantes_de_proveedor.pagar` y alcance TODAS. */
    anticiposSinFacturaAplicada(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId?: string | undefined }> = {},
    ): Promise<RDeConsulta<readonly AnticipoSinAplicar[]>> {
      return leer(contexto, ACCION, (tx) =>
        anticiposSinFacturaAplicadaDentro(tx, contexto, entrada, libro),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Lo que se aplicó de saldos a favor contra UN comprobante, pago por pago, con su proveedor y lo que le falta pagar. Guard `comprobantes_de_proveedor.pagar` y alcance TODAS. */
    aplicacionesAlComprobante(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteId: string }>,
    ): Promise<RDeConsulta<AplicacionesDelComprobante>> {
      return leer(contexto, ACCION, (tx) =>
        aplicacionesAlComprobanteDentro(tx, contexto, entrada, libro),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los pagos a cuenta y anticipos de un proveedor, con sus retenciones y los datos vigentes de cada certificado. */
    pagosDeUnProveedor(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<RDeConsulta<readonly PagoACuentaDeUnProveedor[]>> {
      return leer(contexto, ACCION, (tx) => pagosDeUnProveedorDentro(tx, contexto, entrada)).then(
        (r) => (r.ok ? r.valor : r),
      );
    },
    /** Las retenciones vigentes con datos incompletos de un período (fecha del pago), paginadas, con el contador «N de M» y la suma de lo incompleto. Alcance TODAS. */
    retencionesConDatosIncompletos(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeRetencionesIncompletas = {},
    ): Promise<RDeConsulta<PaginaDeRetencionesIncompletas>> {
      return leer(contexto, ACCION, (tx) =>
        retencionesConDatosIncompletosDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
