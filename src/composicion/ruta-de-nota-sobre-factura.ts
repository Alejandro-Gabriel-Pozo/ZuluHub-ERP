import { valorDePerilla } from "../capacidades/planes/derechos";
import type { ContextoOperativo } from "../contexto/contexto";
import { ORIGENES_QUE_SE_CARGAN } from "../modulos/fiscal/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { corteDeFacturas } from "./barrido-de-facturas-a-cuenta";
import type { TxDeApp } from "./conexiones";

/**
 * B (DEC-CCL-022): de dónde sale la deuda que baja una nota de crédito que no es de un ticket. Dada la factura que corrige:
 *  · `CARGADA`: la factura ya dejó su cargo en la cuenta del cliente (A, 0209): la nota lo baja.
 *  · `PENDIENTE`: la factura TODAVÍA no se cargó pero se va a cargar (a mano o de estadía, a cuenta corriente, con cliente, con la perilla encendida y creada desde el corte): la nota espera (el trabajo se reintenta). Sin esto, una nota que llega
 *    antes que el cargo quedaría marcada «sin efecto» para siempre.
 *  · `NINGUNA`: no hay cargo ni lo habrá (el cliente no está en la cuenta, la perilla está apagada, la factura es anterior al corte): la nota sigue su camino de siempre (`SIN_TICKET`, sin efecto).
 */
export type RutaDeLaNotaSobreFactura = "CARGADA" | "PENDIENTE" | "NINGUNA";

export async function rutaDeLaNotaSobreFactura(
  tx: Pick<TxDeApp, "lecturasDeFacturasParaCargar" | "facturasCargadas" | "derechos">,
  contexto: ContextoOperativo,
  empresa: EmpresaId,
  facturaId: string,
): Promise<RutaDeLaNotaSobreFactura> {
  const marca = await tx.facturasCargadas.deLaFactura(empresa, facturaId);
  if (marca !== null) return marca.resultado === "CARGADA" ? "CARGADA" : "NINGUNA";
  const factura = await tx.lecturasDeFacturasParaCargar.deLaFactura(empresa, facturaId);
  if (
    factura === null ||
    !ORIGENES_QUE_SE_CARGAN.includes(factura.origenTipo) ||
    factura.clienteId === null ||
    factura.aCuenta === null
  ) {
    return "NINGUNA";
  }
  const derechos = await tx.derechos.deLaEmpresa(contexto);
  const encendida = valorDePerilla(derechos, "cargar_facturas_a_cuenta");
  const corteBruto = valorDePerilla(derechos, "corte_de_cargo_de_facturas");
  if (encendida.tipo !== "INTERRUPTOR" || !encendida.encendida || corteBruto.tipo !== "LIMITE") {
    return "NINGUNA";
  }
  const corte = corteDeFacturas(corteBruto.limite);
  return corte !== null && factura.creadoEn.getTime() >= corte.getTime() ? "PENDIENTE" : "NINGUNA";
}
