import { importeDesdeTexto } from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { esImporteValido } from "../cobrar/modelo-de-cobro";

/**
 * Lo que la factura manda cuando va a la cuenta corriente de un cliente del directorio (0276). El importe sigue al total hasta que la persona lo cambia; viaja solo si es menos que el total. Con exactos,
 * nunca con punto flotante; el servidor vuelve a decidir.
 */
export function aCuentaDeLaFactura(
  entrada: Readonly<{
    condicionDeVenta: readonly string[];
    clienteId: string | null;
    escrito: string | null;
    total: string;
  }>,
): Readonly<{
  /** Lo que se ve en el campo; `null`: no se muestra. */
  importe: string | null;
  valido: boolean;
  pedido: Readonly<{ receptorParteId?: string; importeACuenta?: string }>;
}> {
  const { condicionDeVenta, clienteId, escrito, total } = entrada;
  if (clienteId === null || !condicionDeVenta.includes("CUENTA_CORRIENTE")) {
    return { importe: null, valido: true, pedido: {} };
  }
  const importe = escrito ?? total;
  const unidades = (texto: string) => importeDesdeTexto(ARS, texto).unidades;
  const valido =
    total !== "" &&
    esImporteValido(importe) &&
    unidades(importe) > 0n &&
    unidades(importe) <= unidades(total);
  return {
    importe,
    valido,
    pedido: {
      receptorParteId: clienteId,
      ...(valido && unidades(importe) < unidades(total) ? { importeACuenta: importe } : {}),
    },
  };
}
