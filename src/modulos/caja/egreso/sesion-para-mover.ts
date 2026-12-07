import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { jornadaDeSucursal, type ErrorDeJornadaNoAbierta } from "../../cierre/publico";
import type { TxDeCaja } from "../casos-de-uso/contrato";
import {
  decidirCajaParaCobrar,
  decidirSesionParaCobrar,
  type ErrorDeSesionParaCobrar,
} from "../dominio/cobrar";
import type { SesionGuardada } from "../persistencia/repositorio-de-sesiones";

export type ErrorAlTomarLaSesion =
  | "CAJA_NO_ENCONTRADA"
  | "CAJA_INACTIVA"
  | "CAJA_DE_OTRA_SUCURSAL"
  | ErrorDeSesionParaCobrar
  | ErrorDeJornadaNoAbierta;

/**
 * La sesión en la que se mueve plata de la caja por origen (el egreso de un pago y el ingreso de un reintegro): la caja existe, está activa y es de la sucursal pedida; la sesión no cerrada de
 * la caja se toma `FOR UPDATE` (`vigenteParaEgresar`: el inicio del cierre y los otros movimientos esperan, y recién después se lee el efectivo) y tiene que estar `ABIERTA`; y la jornada
 * de la sesión, abierta. Una sola manera de resolverlo: el egreso y el ingreso no la escriben dos veces. Corre en la transacción de quien llama (serializable) y no autoriza.
 */
export async function tomarLaSesionParaMover(
  tx: TxDeCaja,
  empresaId: EmpresaId,
  entrada: Readonly<{ cajaId: string; sucursalId: string }>,
): Promise<Resultado<SesionGuardada, ErrorAlTomarLaSesion>> {
  const caja = await tx.cajas.obtener(empresaId, entrada.cajaId);
  const cajaAdmitida = decidirCajaParaCobrar({ caja, sucursalPedida: entrada.sucursalId });
  if (!cajaAdmitida.ok) return cajaAdmitida;
  const sesionVigente = await tx.sesiones.vigenteParaEgresar(empresaId, entrada.cajaId);
  const sesionAdmitida = decidirSesionParaCobrar({ cajaId: entrada.cajaId, sesionVigente });
  if (!sesionAdmitida.ok) return sesionAdmitida;
  // `sesionVigente` no es nula si la decisión salió bien.
  const sesion = sesionVigente as NonNullable<typeof sesionVigente>;
  const jornada = await jornadaDeSucursal.asegurarAbiertaEnTx(
    tx,
    empresaId,
    sesion.sucursalId,
    sesion.fechaDeNegocio,
  );
  return jornada.ok ? ok(sesion) : err(jornada.error);
}
