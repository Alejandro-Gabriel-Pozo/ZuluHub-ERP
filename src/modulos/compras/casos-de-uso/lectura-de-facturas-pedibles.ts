import type { ContextoOperativo } from "../../../contexto/contexto";
import { estadoDeLaCuentaDentro, type EstadoDeLaCuenta } from "./lectura-de-cuenta-bancaria";
import { ok } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { leerImporte } from "../dominio/decimal";
import { esUuid } from "../dominio/identificadores";
import type { DependenciasDeConsultasDeCompras, TxDeConsultasDeCompras } from "./contrato";
import {
  conAlcanceTotal,
  facturasAbiertasDelProveedorDentro,
  type FacturaAbiertaDelProveedor,
  type RLectura,
} from "./lectura-de-pagos-a-cuenta";
import { MAXIMO_DE_FACTURAS_DEL_PEDIDO, sePuedeActualizar, sePuedePedir } from "./pedibilidad";

const directorio = crearDirectorioDePartes();

/** SUPUESTO (DEC-COM-295): al actualizar se propone lo pedido antes, o lo que se debe si es menos; la persona lo puede cambiar. */
const menorImporte = (a: string, b: string): string =>
  (leerImporte(a) ?? 0n) <= (leerImporte(b) ?? 0n) ? a : b;

/** Lo que necesita la pantalla de «pedir el pago» de un proveedor. */
export type LoPedibleDelProveedor = Readonly<{
  proveedorNombre: string | null;
  /** Si hay a quién mandarlo. La dirección no sale: la pantalla no la necesita. */
  hayDestinatario: boolean;
  /** 0281: cómo está la cuenta del proveedor, sin ningún número. */
  cuentaBancaria: EstadoDeLaCuenta;
  /** `pedidoCerrado`: el número del pedido cerrado en el que ya se pidió, para avisarlo; `null` si no hubo. */
  /** Solo al actualizar un pedido: su nota, para que el nuevo no salga sin ella. */
  nota?: string;
  facturas: readonly (FacturaAbiertaDelProveedor &
    Readonly<{ pedidoCerrado: number | null; sugerido?: string }>)[];
}>;

/**
 * Las facturas y gastos de un proveedor que se pueden pedir HOY: con saldo pendiente y sin pago ni pedido vigente, de la que vence primero a la última (hasta las que admite un pedido). SOLO LECTURA: el envío vuelve a
 * verificar cada una bajo su bloqueo. Alcance sobre TODAS las sucursales, como el envío (DEC-COM-196).
 */
export function facturasPediblesDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ proveedorId: string; reemplaza?: string | undefined }>,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
): Promise<RLectura<LoPedibleDelProveedor>> {
  const { empresaId } = contexto;
  return conAlcanceTotal(tx, contexto, async () => {
    const abiertas = await facturasAbiertasDelProveedorDentro(tx, contexto, entrada, libro);
    if (!abiertas.ok) return abiertas;
    // Al actualizar un pedido solo van sus facturas, con lo que se había pedido (sin pasar de lo que se debe hoy).
    const suyas = new Map<string, string>();
    let notaDeAntes: string | null = null;
    const { reemplaza } = entrada;
    if (reemplaza !== undefined) {
      const viejo = esUuid(reemplaza) ? await tx.pedidosDePago.porId(empresaId, reemplaza) : null;
      const vale =
        viejo !== null &&
        viejo.anulaA === null &&
        viejo.proveedorId === entrada.proveedorId &&
        (await tx.pedidosDePago.espejoDe(empresaId, viejo.id)) === null &&
        (await sePuedeActualizar(tx, empresaId, viejo.id));
      // Si el pedido ya no se puede actualizar, no se ofrece ninguna factura.
      for (const l of vale ? await tx.pedidosDePago.lineasDe(empresaId, viejo.id) : []) {
        suyas.set(l.comprobanteId, l.importe);
      }
      if (vale) notaDeAntes = viejo.nota;
    }
    const facturas: LoPedibleDelProveedor["facturas"][number][] = [];
    for (const factura of abiertas.valor) {
      if (facturas.length === MAXIMO_DE_FACTURAS_DEL_PEDIDO) break;
      const c = await tx.comprobantesDeProveedor.obtener(empresaId, factura.comprobanteId);
      const pedidoAntes = suyas.get(factura.comprobanteId);
      if (reemplaza !== undefined && pedidoAntes === undefined) continue;
      if (c === null || !(await sePuedePedir(tx, empresaId, c, reemplaza))) continue;
      // Si se puede pedir y hay un pedido vigente, está cerrado.
      const anterior = await tx.pedidosDePago.pedidoVigenteDeLaFactura(empresaId, c.id);
      const pedido = anterior === null ? null : await tx.pedidosDePago.porId(empresaId, anterior);
      facturas.push({
        ...factura,
        pedidoCerrado: pedido === null || pedido.id === reemplaza ? null : pedido.numero,
        ...(pedidoAntes === undefined
          ? {}
          : { sugerido: menorImporte(pedidoAntes, factura.pendiente) }),
      });
    }
    const nombres = await directorio.nombresParaMostrar(tx, empresaId, [entrada.proveedorId]);
    return ok({
      proveedorNombre: nombres.get(entrada.proveedorId) ?? null,
      hayDestinatario: (await tx.pedidosDePago.destinatarioVigente(empresaId)) !== null,
      cuentaBancaria: await estadoDeLaCuentaDentro(tx, contexto, entrada.proveedorId),
      ...(notaDeAntes === null ? {} : { nota: notaDeAntes }),
      facturas,
    });
  });
}
