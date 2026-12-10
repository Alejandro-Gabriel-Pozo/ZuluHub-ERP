import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { FormularioDeCargaDeComprobante } from "./FormularioDeCargaDeComprobante.cliente";
import type { DatosDeLaCarga, ResultadoDeLaCarga } from "./modelo-de-carga-de-comprobante";
import type { TextosDeLaCargaDeComprobante } from "./textos-de-la-carga-de-comprobante";

export type PropsDePantallaDeCargaDeComprobante = Readonly<{
  datos: DatosDeLaCarga;
  textos: TextosDeLaCargaDeComprobante;
  /** `cargarFacturaAccion` con el id del intento y la sucursal ya ligados. */
  accion: (previo: ResultadoDeLaCarga, datos: FormData) => Promise<ResultadoDeLaCarga>;
  rutaDeCargar: string;
}>;

/**
 * La pantalla «Cargar comprobante» (CVC-3c-2): sin puntos de venta externos activos en la sucursal dice por qué no se puede cargar («Todavía no hay puntos de venta externos en esta sucursal.») y sin conceptos
 * orienta («Pedí a un gerente o administrador que cree el concepto que falta.»); en los dos casos no ofrece «Guardar». Con los dos, el formulario. Mostrar no es autorizar: el servidor valida todo.
 */
export function PantallaDeCargaDeComprobante({
  datos,
  textos,
  accion,
  rutaDeCargar,
}: PropsDePantallaDeCargaDeComprobante) {
  if (datos.puntos.length === 0) return <Texto>{textos.sinPuntos}</Texto>;
  if (datos.conceptos.length === 0) return <Texto>{textos.sinConceptos}</Texto>;
  return (
    <Pila separacion={4}>
      <FormularioDeCargaDeComprobante
        accion={accion}
        datos={datos}
        textos={textos}
        rutaDeCargar={rutaDeCargar}
      />
    </Pila>
  );
}
