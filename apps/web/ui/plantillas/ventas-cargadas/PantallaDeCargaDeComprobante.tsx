import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { FormularioDeCargaDeComprobante } from "./FormularioDeCargaDeComprobante.cliente";
import type { BuscarCobros } from "./modelo-de-cobros";
import type { TextosDeCobros } from "./textos-de-cobros";
import type {
  DatosDeLaCarga,
  ResultadoDeLaBusqueda,
  ResultadoDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import type { ResultadoDeClientes, ResultadoDeTickets } from "./modelo-de-cliente-y-tickets";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

export type PropsDePantallaDeCargaDeComprobante = Readonly<{
  datos: DatosDeLaCarga;
  textos: TextosDeLaCargaDeComprobante;
  /** Los cobros de caja de la sucursal, para «Elegir cobros» (CVC-3). */
  buscarCobros: BuscarCobros;
  textosDeCobros: TextosDeCobros;
  /** `cargarComprobanteAccion` con el id del intento y la sucursal ya ligados. */
  accion: (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
  /** `buscarFacturasAccion` con la sucursal ya ligada. */
  buscar: (escrito: string) => Promise<ResultadoDeLaBusqueda>;
  rutaDeCargar: string;
  /** `buscarClientesAccion` y `buscarTicketsAccion` (con la sucursal ligada), para el campo «Cliente» (0242). */
  buscarClientes: (escrito: string) => Promise<ResultadoDeClientes>;
  buscarTickets: (clienteId: string, fecha: string) => Promise<ResultadoDeTickets>;
}>;

/**
 * La pantalla «Cargar comprobante» (CVC-3c-2): sin puntos de venta externos activos en la sucursal dice por qué no se puede cargar («Todavía no hay puntos de venta externos en esta sucursal.») y sin conceptos
 * orienta («Pedí a un gerente o administrador que cree el concepto que falta.»); en los dos casos no ofrece «Guardar». Con los dos, el formulario. Mostrar no es autorizar: el servidor valida todo.
 */
export function PantallaDeCargaDeComprobante({
  datos,
  textos,
  accion,
  buscar,
  rutaDeCargar,
  buscarClientes,
  buscarTickets,
  buscarCobros,
  textosDeCobros,
}: PropsDePantallaDeCargaDeComprobante) {
  if (datos.puntos.length === 0) return <Texto>{textos.sinPuntos}</Texto>;
  if (datos.conceptos.length === 0) return <Texto>{textos.sinConceptos}</Texto>;
  return (
    <Pila separacion={4}>
      <FormularioDeCargaDeComprobante
        accion={accion}
        buscar={buscar}
        datos={datos}
        textos={textos}
        rutaDeCargar={rutaDeCargar}
        buscarClientes={buscarClientes}
        buscarTickets={buscarTickets}
        buscarCobros={buscarCobros}
        textosDeCobros={textosDeCobros}
      />
    </Pila>
  );
}
