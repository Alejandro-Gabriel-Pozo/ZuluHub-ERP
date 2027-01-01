import { valorDePerilla } from "../../../capacidades/planes/derechos";
import { corteDeFacturas } from "../dominio/carga-de-facturas";

/** Desde cuándo la empresa carga las facturas a cuenta; `null`: apagada o sin fecha de corte. La misma regla para el barrido y para lo que ofrece «Emitir». */
export function corteDeLaCarga(derechos: Parameters<typeof valorDePerilla>[0]): Date | null {
  const encendida = valorDePerilla(derechos, "cargar_facturas_a_cuenta");
  const corte = valorDePerilla(derechos, "corte_de_cargo_de_facturas");
  if (encendida.tipo !== "INTERRUPTOR" || !encendida.encendida || corte.tipo !== "LIMITE") {
    return null;
  }
  return corteDeFacturas(corte.limite);
}
