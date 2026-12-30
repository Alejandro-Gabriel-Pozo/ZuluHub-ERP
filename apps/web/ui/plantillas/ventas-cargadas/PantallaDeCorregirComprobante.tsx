import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { FormularioDeCargaDeComprobante } from "./FormularioDeCargaDeComprobante.cliente";
import type { BuscarCobros, CobroElegido } from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";
import type {
  DatosDeLaCarga,
  ResultadoDeLaCarga,
  TextosDeLaCorreccion,
  ValoresInicialesDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import type { ResultadoDeClientes, ResultadoDeTickets } from "./modelo-de-cliente-y-tickets";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

export type PropsDePantallaDeCorregirComprobante = Readonly<{
  datos: DatosDeLaCarga;
  textos: TextosDeLaCargaDeComprobante;
  /** Los cobros de caja de la sucursal, para «Elegir cobros» (CVC-3). */
  buscarCobros: BuscarCobros;
  textosDeCobros: TextosDeCobros;
  /** La factura que se corrige y los cobros que tiene hoy. */
  cobros: Readonly<{ comprobanteId: string; cobros: readonly CobroElegido[]; total: string }>;
  textosDeLaCorreccion: TextosDeLaCorreccion;
  inicial: ValoresInicialesDeLaCarga;
  /** `corregirComprobanteAccion` con el comprobante, la versión que se vio, el id del intento y lo que el formulario no edita ya ligados (`.bind`). */
  accion: (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
  /** Adónde lleva «Cargar otro» (no se muestra al corregir: sale bien y vuelve al detalle). */
  rutaDeCargar: string;
  /** `buscarClientesAccion` y `buscarTicketsAccion` (con la sucursal ligada), para el campo «Cliente» (0242). */
  buscarClientes: (escrito: string) => Promise<ResultadoDeClientes>;
  buscarTickets: (clienteId: string, fecha: string) => Promise<ResultadoDeTickets>;
}>;

/**
 * La pantalla «Corregir» (CVC-3d-2b; maqueta v14, estado 6): el formulario de la carga precargado con lo que dice la factura, más el motivo; sin elegir la clase (es una factura). Sin tocar los cobros ni el total, el servidor conserva el cobro del
 * anterior; los cobros vinculados se pueden cambiar (CVC-3). Sin puntos o sin conceptos activos dice por qué no se puede, como la carga. Mostrar no es autorizar: el servidor valida todo.
 */
export function PantallaDeCorregirComprobante({
  datos,
  textos,
  textosDeLaCorreccion,
  inicial,
  accion,
  rutaDeCargar,
  buscarClientes,
  buscarTickets,
  buscarCobros,
  textosDeCobros,
  cobros,
}: PropsDePantallaDeCorregirComprobante) {
  if (datos.puntos.length === 0) return <Texto>{textos.sinPuntos}</Texto>;
  if (datos.conceptos.length === 0) return <Texto>{textos.sinConceptos}</Texto>;
  return (
    <Pila separacion={4}>
      <FormularioDeCargaDeComprobante
        accion={accion}
        datos={datos}
        textos={textos}
        rutaDeCargar={rutaDeCargar}
        buscarClientes={buscarClientes}
        buscarTickets={buscarTickets}
        buscarCobros={buscarCobros}
        textosDeCobros={textosDeCobros}
        correccion={{ inicial, textos: textosDeLaCorreccion, ...cobros }}
      />
    </Pila>
  );
}
