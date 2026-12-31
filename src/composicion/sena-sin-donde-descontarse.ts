import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { POLITICA_VIGENTE } from "../primitivas/dinero/redondeo";
import { calcularRenglones, LIMITES_DE_COMPROBANTE } from "../modulos/fiscal/publico";
import { nochesSinPasarEnTx, type CargosAFacturar } from "../modulos/reservas/publico";
import { renglonesDeTicketsCargadosEnTx } from "../modulos/ventas/publico";
import type { FacturaArmadaDeEstadia, SeleccionDeEstadia } from "./armado-de-la-factura-de-estadia";
import type { TxDeApp } from "./conexiones";
import { aRenglonDeOrigen } from "./facturacion-de-tickets";

/**
 * El aviso de la seña que no se va a poder descontar por su alícuota. Es solo informativo: lo pide la vista previa, no la emisión, y si no puede calcularlo no avisa (nunca frena una factura).
 */
type Dato = Readonly<{
  entrada: SeleccionDeEstadia;
  cuenta: CargosAFacturar;
  armada: Pick<FacturaArmadaDeEstadia, "senasDisponibles" | "descuentos" | "total">;
}>;

/** Lo que de la estadía todavía no está en ninguna factura, fuera de lo elegido ahora, por alícuota: noches en la cuenta, noches sin pasar y consumos. `null`: no se puede saber. */
async function porFacturarLuegoEnTx(
  tx: TxDeApp,
  reglas: ReglasDeEmpresa,
  contexto: ContextoOperativo,
  { entrada, cuenta }: Dato,
): Promise<ReadonlyMap<string, Importe> | null> {
  const suma = new Map<string, Importe>();
  const sumarle = (alicuota: string | null, importe: Importe) => {
    if (alicuota === null || importe.unidades <= 0n) return;
    suma.set(alicuota, sumar(suma.get(alicuota) ?? importeCero(ARS), importe));
  };
  const noches = [
    ...cuenta.pendientes.filter(
      (c) => c.origen !== "CONSUMO" && c.noche !== null && !entrada.noches.includes(c.noche),
    ),
    ...(await nochesSinPasarEnTx(tx, contexto, entrada.estadiaId)),
  ];
  for (const n of noches) {
    const producto =
      n.productoId === null ? null : await tx.productos.obtener(contexto.empresaId, n.productoId);
    if (producto === null) return null;
    sumarle(producto.alicuota, importeDesdeTexto(ARS, n.importe));
  }
  const ticketIds = cuenta.pendientes.flatMap((c) =>
    c.origen === "CONSUMO" && c.ticketId !== null && !entrada.consumos.includes(c.id)
      ? [c.ticketId]
      : [],
  );
  if (ticketIds.length === 0) return suma;
  const tickets = await renglonesDeTicketsCargadosEnTx(
    tx,
    contexto,
    {
      estadiaId: entrada.estadiaId,
      ticketIds,
      largoMaximoDeLaDescripcion: LIMITES_DE_COMPROBANTE.descripcion,
    },
    reglas,
  );
  if (!tickets.ok) return null;
  for (const renglon of tickets.valor.flatMap((t) => t.renglones)) {
    const convertido = aRenglonDeOrigen(renglon);
    if (!convertido.ok) return null;
    const calculo = calcularRenglones(
      ARS,
      [{ ...convertido.valor, descuento: null }],
      "IVA_INCLUIDO",
      POLITICA_VIGENTE,
    );
    if (!calculo.ok) return null;
    sumarle(convertido.valor.alicuota, calculo.valor.total);
  }
  return suma;
}

/**
 * La parte de las señas que no va a tener de qué descontarse POR SU ALÍCUOTA: lo que no se usa en esta factura y tampoco entra en lo que de esa misma alícuota queda por facturar. Solo cuando la
 * factura sale por algo (si la seña cubre todo, lo que sobra no es por la alícuota).
 */
export async function senaSinDondeDescontarseEnTx(
  tx: TxDeApp,
  reglas: ReglasDeEmpresa,
  contexto: ContextoOperativo,
  dato: Dato,
): Promise<Importe> {
  const nada = importeCero(ARS);
  const { senasDisponibles, descuentos, total } = dato.armada;
  if (total.unidades <= 0n) return nada;
  const sobra = new Map<string, Importe>();
  for (const sena of senasDisponibles) {
    if (sena.alicuota === null) continue;
    const resto = descuentos
      .filter((d) => d.cobroId === sena.id)
      .reduce((queda, d) => restar(queda, d.importe), sena.disponible);
    if (resto.unidades > 0n)
      sobra.set(sena.alicuota, sumar(sobra.get(sena.alicuota) ?? nada, resto));
  }
  if (sobra.size === 0) return nada;
  const luego = await porFacturarLuegoEnTx(tx, reglas, contexto, dato);
  if (luego === null) return nada;
  return [...sobra].reduce((suma, [alicuota, resto]) => {
    const sinDonde = restar(resto, luego.get(alicuota) ?? nada);
    return sinDonde.unidades > 0n ? sumar(suma, sinDonde) : suma;
  }, nada);
}
