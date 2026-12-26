import type { ContextoOperativo } from "../../../contexto/contexto";

/** Si la cuenta de un ticket es de una mesa (entera o una parte de una dividida); `null` si no. `conPlatoCompartido`: lleva la parte de un plato repartido entre cuentas. */
export type MesaDeLaCuenta = Readonly<{
  forma: "PARTE" | "ENTERA";
  conPlatoCompartido: boolean;
}> | null;

/**
 * Lo que la ficha del ticket necesita saber de la mesa para avisar antes de anular (lectura). Lo implementa la composición con `salon`. Va por ventas, con el permiso de ver tickets: el aviso lo ve
 * quien puede anular, tenga o no acceso al salón (DEC-VEN-161).
 */
export interface MesaDelTicket<Tx> {
  deLaCuentaEnTx(tx: Tx, contexto: ContextoOperativo, cuentaId: string): Promise<MesaDeLaCuenta>;
}
