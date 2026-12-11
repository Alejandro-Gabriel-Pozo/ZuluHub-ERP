import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import { marcaDeServicioDesdeTexto } from "../dominio/periodo-de-servicio";
import {
  agregarLineaConMarcaEnTx,
  type EntradaDeAgregarLinea,
  type SalidaDeAgregarLinea,
} from "./agregar-linea";
import type { OpcionesDeLaVenta } from "./comun";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";

type R<S> = Resultado<S, ErrorDeVentas>;

/**
 * La entrada de `agregarLineaConPeriodoEnTx` (0165): la de siempre más el período de servicio y el encuadre del renglón. Es una entrada APARTE a propósito:
 * `EntradaDeAgregarLinea` (la que arma la web, el salón y la venta rápida) no tiene estos campos, así que el navegador nunca puede fijarlos. Fechas civiles
 * de Argentina `AAAA-MM-DD` tal como las guarda quien reserva; nunca un instante convertido.
 */
export type EntradaDeAgregarLineaConPeriodo = EntradaDeAgregarLinea &
  Readonly<{
    periodo: Readonly<{ desde: string; hasta: string }>;
    /** Qué se alquila: texto opaco con la forma `FORMA_DEL_ENCUADRE`; la lista cerrada de valores la declara quien lo decide (reservas), no Ventas. */
    encuadre: string;
  }>;

/**
 * `agregarLineaConPeriodoEnTx` (0165; brief de servicios con período, PR-1): lo mismo que `agregarLineaEnTx` más el período de servicio y el encuadre del
 * renglón, que se congelan con él (la base los impide editar: `linea_inmutable`). Es la ÚNICA entrada que los escribe y solo la usa quien reserva (la web
 * y toda otra entrada usan `agregarLineaEnTx`, que no tiene los campos); una regla de arquitectura lo cuida. Quien llama pasa la `persona` ya autorizada
 * en SU caso de uso, como con `agregarLineaEnTx`. Un período o un encuadre inválido se rechaza ANTES de leer o escribir nada; un renglón que mezcla con los
 * del ticket (con y sin período, o encuadres distintos) es `TICKET_MIXTO_CON_PERIODO` y revierte todo. Repetir el pedido (mismo `lineaId`, mismo contenido,
 * mismo período y encuadre) devuelve lo hecho; el mismo id con otro período o encuadre es `LINEA_ID_EN_USO`.
 */
export async function agregarLineaConPeriodoEnTx(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeAgregarLineaConPeriodo,
  ventaOpciones: OpcionesDeLaVenta = {},
): Promise<R<SalidaDeAgregarLinea>> {
  const marca = marcaDeServicioDesdeTexto({
    desde: entrada.periodo.desde,
    hasta: entrada.periodo.hasta,
    encuadre: entrada.encuadre,
  });
  if (!marca.ok) return marca;
  return agregarLineaConMarcaEnTx(tx, contexto, persona, entrada, marca.valor, ventaOpciones);
}
