import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TxDeReservas } from "./contrato";

/**
 * Ocupar y liberar recursos por franja DENTRO de la transacción de quien llama (0421): la única puerta a esa ocupación, para los turnos y para lo que sume su columna de dueño.
 * Los recursos se toman en orden de id (dos pedidos cruzados no se traban entre sí). La superposición la impide la base: la violación sale como `RECURSO_OCUPADO` al traducir y quien llama no guarda nada.
 */
export type DuenoDeFranja = Readonly<
  { tipo: "TURNO"; turnoId: string } | { tipo: "MESA"; reservaDeMesaId: string }
>;

/** Al liberar una mesa se dice por qué (queda en la ocupación liberada). */
export type DuenoALiberar = Readonly<
  | { tipo: "TURNO"; turnoId: string }
  | {
      tipo: "MESA";
      reservaDeMesaId: string;
      motivo: "MESA_CANCELADA" | "MESA_NO_VINO" | "MESA_CAMBIADA" | "MESA_CERRADA";
    }
>;

export type FranjaAOcupar = Readonly<{
  sucursalId: string;
  recursoId: string;
  inicio: Date;
  fin: Date;
}>;

type TxDeFranjas = Pick<TxDeReservas, "turnos">;

export async function ocuparFranjasEnTx(
  tx: TxDeFranjas,
  empresaId: EmpresaId,
  pedido: Readonly<{
    dueno: DuenoDeFranja;
    franjas: readonly FranjaAOcupar[];
    /** Una retenida que se cae sola; sin dato, es firme. */
    venceEn?: Date | undefined;
    ahora: Date;
  }>,
): Promise<void> {
  const enOrden = [...pedido.franjas].sort((a, b) => a.recursoId.localeCompare(b.recursoId));
  for (const f of enOrden) {
    await tx.turnos.liberarVencidas(empresaId, f.recursoId, f.inicio, f.fin, pedido.ahora);
    await tx.turnos.ocupar(empresaId, {
      ...f,
      dueno: pedido.dueno,
      venceEn: pedido.venceEn,
      creadaEn: pedido.ahora,
    });
  }
}

/** Libera todo lo vigente de ese dueño. Repetirlo no escribe (devuelve 0). */
export async function liberarFranjasEnTx(
  tx: TxDeFranjas,
  empresaId: EmpresaId,
  dueno: DuenoALiberar,
  ahora: Date,
  motivo: "TURNO_CANCELADO" | "TURNO_AUSENTE" = "TURNO_CANCELADO",
): Promise<number> {
  return tx.turnos.liberarDelDueno(
    empresaId,
    dueno.tipo === "TURNO" ? { ...dueno, motivo } : dueno,
    ahora,
  );
}
