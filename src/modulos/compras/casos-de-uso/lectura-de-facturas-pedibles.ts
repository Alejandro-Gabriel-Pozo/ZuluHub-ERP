import type { ContextoOperativo } from "../../../contexto/contexto";
import { estadoDeLaCuentaDentro, type EstadoDeLaCuenta } from "./lectura-de-cuenta-bancaria";
import { ok } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import type { DependenciasDeConsultasDeCompras, TxDeConsultasDeCompras } from "./contrato";
import {
  conAlcanceTotal,
  facturasAbiertasDelProveedorDentro,
  type FacturaAbiertaDelProveedor,
  type RLectura,
} from "./lectura-de-pagos-a-cuenta";
import { MAXIMO_DE_FACTURAS_DEL_PEDIDO, sePuedePedir } from "./pedibilidad";

const directorio = crearDirectorioDePartes();

/** Lo que necesita la pantalla de «pedir el pago» de un proveedor. */
export type LoPedibleDelProveedor = Readonly<{
  proveedorNombre: string | null;
  /** Si hay a quién mandarlo. La dirección no sale: la pantalla no la necesita. */
  hayDestinatario: boolean;
  /** 0281: cómo está la cuenta del proveedor, sin ningún número. */
  cuentaBancaria: EstadoDeLaCuenta;
  /** `pedidoCerrado`: el número del pedido cerrado en el que ya se pidió, para avisarlo; `null` si no hubo. */
  facturas: readonly (FacturaAbiertaDelProveedor & Readonly<{ pedidoCerrado: number | null }>)[];
}>;

/**
 * Las facturas y gastos de un proveedor que se pueden pedir HOY: con saldo pendiente y sin pago ni pedido vigente, de la que vence primero a la última (hasta las que admite un pedido). SOLO LECTURA: el envío vuelve a
 * verificar cada una bajo su bloqueo. Alcance sobre TODAS las sucursales, como el envío (DEC-COM-196).
 */
export function facturasPediblesDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ proveedorId: string }>,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
): Promise<RLectura<LoPedibleDelProveedor>> {
  const { empresaId } = contexto;
  return conAlcanceTotal(tx, contexto, async () => {
    const abiertas = await facturasAbiertasDelProveedorDentro(tx, contexto, entrada, libro);
    if (!abiertas.ok) return abiertas;
    const facturas: LoPedibleDelProveedor["facturas"][number][] = [];
    for (const factura of abiertas.valor) {
      if (facturas.length === MAXIMO_DE_FACTURAS_DEL_PEDIDO) break;
      const c = await tx.comprobantesDeProveedor.obtener(empresaId, factura.comprobanteId);
      if (c === null || !(await sePuedePedir(tx, empresaId, c))) continue;
      // Si se puede pedir y hay un pedido vigente, está cerrado.
      const anterior = await tx.pedidosDePago.pedidoVigenteDeLaFactura(empresaId, c.id);
      const pedido = anterior === null ? null : await tx.pedidosDePago.porId(empresaId, anterior);
      facturas.push({ ...factura, pedidoCerrado: pedido?.numero ?? null });
    }
    const nombres = await directorio.nombresParaMostrar(tx, empresaId, [entrada.proveedorId]);
    return ok({
      proveedorNombre: nombres.get(entrada.proveedorId) ?? null,
      hayDestinatario: (await tx.pedidosDePago.destinatarioVigente(empresaId)) !== null,
      cuentaBancaria: await estadoDeLaCuentaDentro(tx, contexto, entrada.proveedorId),
      facturas,
    });
  });
}
