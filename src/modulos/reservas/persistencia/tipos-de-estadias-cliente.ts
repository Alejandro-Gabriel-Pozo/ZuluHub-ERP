import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { DatosParaReconocerAlHuesped } from "../dominio/huesped-recurrente";

/** Lo de las estadías que toca al cliente (0177 y 0178); la implementación está en `repositorio-de-estadias-cliente.ts` y el repositorio principal lo suma (`tipos-de-estadias.ts`). */

/** Qué pasó al vincular una estadía con un cliente (0178). */
export type ResultadoDeVincularEstadia = "VINCULADA" | "YA_ESTABA" | "OTRA_PARTE" | "NO_EXISTE";

/** Qué pasó al vincular con un cliente todas las estadías de una reserva: las que se vincularon ahora (con su sucursal, para la constancia) o por qué no se vinculó ninguna. */
export type ResultadoDeVincularLasDeLaReserva =
  | Readonly<{
      estado: "VINCULADAS";
      vinculadas: readonly Readonly<{ id: string; sucursalId: string }>[];
    }>
  | Readonly<{ estado: "YA_ESTABAN" | "OTRA_PARTE" | "NO_EXISTE" }>;

export interface RepositorioDeEstadiasCliente {
  /**
   * Fija el cliente de la estadía (0178), en cualquier estado: `VINCULADA` si no tenía, `YA_ESTABA` si ya era esa misma parte, `OTRA_PARTE` si ya tenía otra (la base no deja pisarla),
   * `NO_EXISTE` si no hay estadía de esa empresa. Lee la estadía `FOR UPDATE` antes de decidir. Una parte de otra empresa o inexistente la rechaza la base (`estadia_parte_fkey`).
   */
  vincularConCliente(
    empresa: EmpresaId,
    id: string,
    parteId: string,
  ): Promise<ResultadoDeVincularEstadia>;
  /**
   * Fija el cliente de TODAS las estadías de la reserva que aún no tienen (todo o nada): toma todas `FOR UPDATE` por id; si alguna ya tiene OTRA parte, `OTRA_PARTE` y no se escribe nada; las
   * que ya tienen ESA parte se saltean (si no queda ninguna sin cliente, `YA_ESTABAN`); sin estadías de esa empresa, `NO_EXISTE`. Una parte ajena o anonimizada la rechaza la base.
   */
  vincularLasDeLaReserva(
    empresa: EmpresaId,
    reservaId: string,
    parteId: string,
  ): Promise<ResultadoDeVincularLasDeLaReserva>;
  /**
   * Vacía los datos personales (titular, teléfono, correo, documento y nota) de TODAS las estadías vinculadas a la parte que todavía no se vaciaron, de cualquier estado, y deja
   * `anonimizada_en`. Devuelve cuántas; repetirlo no toca nada (0).
   */
  anonimizarDeLaParte(empresa: EmpresaId, parteId: string, ahora: Date): Promise<number>;
  /**
   * Si la empresa tiene una estadía EN_CASA o FINALIZADA que coincida en ALGUNA de las señales válidas de lo escrito (`datos`; una señal inválida no cuenta) (documento tipo y número, teléfono por sus últimos 10 dígitos, correo exacto; DEC-RES-045),
   * salvo `excluirEstadiaId` y las estadías de `excluirReservaId` (las habitaciones de una reserva comparten los datos del titular). Solo lee y no devuelve nada de la estadía encontrada. Sin señales, `false`.
   */
  huespedYaSeAlojo(
    empresa: EmpresaId,
    datos: DatosParaReconocerAlHuesped,
    excluirEstadiaId?: string,
    excluirReservaId?: string,
  ): Promise<boolean>;
}
