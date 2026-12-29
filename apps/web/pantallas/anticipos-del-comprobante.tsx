import type { ReactNode } from "react";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  aplicarDesdeElComprobanteAccion,
  deshacerLaAplicacionAccion,
} from "../app/s/app/acciones-de-cuenta-del-proveedor";
import {
  cargarLoDeLosAnticiposDelComprobante,
  nuevaClaveDeCuenta,
} from "../servidor/cuenta-del-proveedor";
import { SeccionDeAnticiposDelComprobante } from "../ui/plantillas/compras/cuenta/SeccionDeAnticiposDelComprobante";
import { textosDeCuenta } from "../ui/plantillas/compras/cuenta/textos-de-cuenta";

/**
 * Lo de los anticipos en el detalle de una factura o de un gasto (Compras CP-2c-2): carga lo aplicado, lo que falta pagar y los anticipos del proveedor, y arma la sección con las acciones ya ligadas al comprobante, a la clave de
 * cada intento y a la ruta del detalle (`.bind`: no viajan en un campo). `null` si la persona no puede ver ni hacer nada o si no se pudo leer (el detalle sigue igual, sin la sección: todo nace cerrado). Una sola copia para los dos
 * detalles.
 */
export async function anticiposDelComprobante(
  contexto: ContextoOperativo,
  comprobanteId: string,
  ruta: string,
): Promise<ReactNode> {
  const lo = await cargarLoDeLosAnticiposDelComprobante(contexto, comprobanteId);
  if (lo === null) return null;
  return (
    <SeccionDeAnticiposDelComprobante
      permisos={lo.permisos}
      pendiente={lo.aplicaciones.pendiente}
      aplicaciones={lo.aplicaciones.aplicaciones}
      anticipos={lo.anticipos}
      pedidos={lo.pedidos}
      acciones={{
        aplicar: aplicarDesdeElComprobanteAccion.bind(
          null,
          comprobanteId,
          nuevaClaveDeCuenta(),
          ruta,
        ),
        deshacer: (pagoId) =>
          deshacerLaAplicacionAccion.bind(null, pagoId, comprobanteId, nuevaClaveDeCuenta(), ruta),
      }}
      textos={textosDeCuenta()}
    />
  );
}
