import { valorDePerilla } from "../capacidades/planes/derechos";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { corteDeFacturas } from "./barrido-de-facturas-a-cuenta";
import type { TxDeApp } from "./conexiones";

/**
 * B (DEC-CCL-022): de dónde sale la deuda que baja una nota de crédito que no es de un ticket. Dada la factura que corrige:
 *  · `CARGADA`: la factura ya dejó su cargo en la cuenta del cliente (A, 0209): la nota lo baja.
 *  · `PENDIENTE`: la factura TODAVÍA no se cargó pero se va a cargar (a mano o de estadía, a cuenta corriente, con cliente, con la perilla encendida y creada desde el corte): la nota espera (el trabajo se reintenta). Sin esto, una nota que llega
 *    antes que el cargo quedaría marcada «sin efecto» para siempre.
 *  · `TODAVIA_NO`: es a cuenta y con cliente, pero hoy no se carga (perilla apagada o sin corte, o anterior al corte). La nota NO se marca: si después se carga, se aplica en esa misma transacción.
 *  · `NINGUNA`: no hay cargo ni lo habrá (sin cliente, no es a cuenta o su carga se cerró sin efecto): la nota sigue su camino de siempre (`SIN_TICKET`, sin efecto).
 */
export type RutaDeLaNotaSobreFactura = "CARGADA" | "PENDIENTE" | "TODAVIA_NO" | "NINGUNA";

export async function rutaDeLaNotaSobreFactura(
  tx: Pick<TxDeApp, "lecturasDeFacturasParaCargar" | "facturasCargadas" | "derechos">,
  contexto: ContextoOperativo,
  empresa: EmpresaId,
  facturaId: string,
): Promise<RutaDeLaNotaSobreFactura> {
  const marca = await tx.facturasCargadas.deLaFactura(empresa, facturaId);
  if (marca !== null) return marca.resultado === "CARGADA" ? "CARGADA" : "NINGUNA";
  const factura = await tx.lecturasDeFacturasParaCargar.deLaFactura(empresa, facturaId);
  if (factura === null || factura.clienteId === null || factura.aCuenta === null) {
    return "NINGUNA";
  }
  const derechos = await tx.derechos.deLaEmpresa(contexto);
  const encendida = valorDePerilla(derechos, "cargar_facturas_a_cuenta");
  const corteBruto = valorDePerilla(derechos, "corte_de_cargo_de_facturas");
  if (encendida.tipo !== "INTERRUPTOR" || !encendida.encendida || corteBruto.tipo !== "LIMITE") {
    return "TODAVIA_NO";
  }
  const corte = corteDeFacturas(corteBruto.limite);
  return corte !== null && factura.creadoEn.getTime() >= corte.getTime()
    ? "PENDIENTE"
    : "TODAVIA_NO";
}
