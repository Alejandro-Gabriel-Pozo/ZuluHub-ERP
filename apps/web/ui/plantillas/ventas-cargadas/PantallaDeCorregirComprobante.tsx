import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { FormularioDeCargaDeComprobante } from "./FormularioDeCargaDeComprobante.cliente";
import type {
  DatosDeLaCarga,
  ResultadoDeLaCarga,
  TextosDeLaCorreccion,
  ValoresInicialesDeLaCarga,
} from "./modelo-de-carga-de-comprobante";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

export type PropsDePantallaDeCorregirComprobante = Readonly<{
  datos: DatosDeLaCarga;
  textos: TextosDeLaCargaDeComprobante;
  textosDeLaCorreccion: TextosDeLaCorreccion;
  inicial: ValoresInicialesDeLaCarga;
  /** `corregirComprobanteAccion` con el comprobante, la versión que se vio, el id del intento y lo que el formulario no edita ya ligados (`.bind`). */
  accion: (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
  /** Adónde lleva «Cargar otro» (no se muestra al corregir: sale bien y vuelve al detalle). */
  rutaDeCargar: string;
}>;

/**
 * La pantalla «Corregir» (CVC-3d-2b; maqueta v14, estado 6): el formulario de la carga precargado con lo que dice la factura, más el motivo; sin elegir la clase (es una factura) ni el cobro (el servidor conserva el del
 * anterior). Sin puntos o sin conceptos activos dice por qué no se puede, como la carga. Mostrar no es autorizar: el servidor valida todo.
 */
export function PantallaDeCorregirComprobante({
  datos,
  textos,
  textosDeLaCorreccion,
  inicial,
  accion,
  rutaDeCargar,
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
        correccion={{ inicial, textos: textosDeLaCorreccion }}
      />
    </Pila>
  );
}
