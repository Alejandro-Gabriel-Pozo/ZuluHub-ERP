import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** Los tipos y el contrato del repositorio de reservas (cabecera, 0176); la implementación con Kysely está en `repositorio-de-reservas.ts`. */

export type Reserva = Readonly<{
  id: string;
  sucursalId: string;
  /** Legible, por sucursal, sin huecos. */
  numero: number;
  nota: string | null;
  creadaPor: string;
}>;

export type AltaDeReserva = Readonly<{
  id: string;
  sucursalId: string;
  numero: number;
  nota: string | null;
  creadaPor: string;
  dadaDeAltaEn: Date;
}>;

/**
 * La cabecera de la reserva y el contador de números de su sucursal (0176). El número se toma AL FINAL de la transacción de alta: `asegurarContador` (la primera vez de la sucursal; dos altas a
 * la vez la crean una sola vez) y `tomarNumero` (`UPDATE ... ultimo + 1`, que toma el candado de la fila hasta el COMMIT). La cabecera es de solo inserción.
 */
export interface RepositorioDeReservas {
  asegurarContador(empresa: EmpresaId, sucursalId: string): Promise<void>;
  tomarNumero(empresa: EmpresaId, sucursalId: string): Promise<number>;
  /** `undefined` si ya había una reserva con ese id. */
  insertar(empresa: EmpresaId, alta: AltaDeReserva): Promise<Reserva | undefined>;
  porId(empresa: EmpresaId, id: string): Promise<Reserva | null>;
}
