import { Insignia } from "../../../componentes/Insignia";
import type { AccionDeFormulario } from "../../../patrones/FormularioDeAccion.cliente";
import { Pila } from "../../../primitivas/Pila";
import { FormularioDeDesactivarRubro } from "./FormularioDeDesactivarRubro.cliente";
import { FormularioDeNuevoRubro } from "./FormularioDeNuevoRubro.cliente";
import {
  rubrosEnOrdenDeLista,
  type RubroDeLaLista,
  type TextosDeRubrosDeGasto,
} from "./modelo-de-rubros-de-gasto";
import estilos from "./RubrosDeGasto.module.css";

export type PropsDePantallaDeRubrosDeGasto = Readonly<{
  rubros: readonly RubroDeLaLista[];
  textos: TextosDeRubrosDeGasto;
  /** El alta, con el id de este intento ya ligado. */
  accionDeAlta: AccionDeFormulario;
  /** La acción de desactivar de cada rubro activo, con el rubro y la versión que se vieron ya ligados. */
  accionDeDesactivar: (rubro: RubroDeLaLista) => AccionDeFormulario;
}>;

/**
 * «Rubros de gasto» (Compras GS-1): el alta arriba y debajo la lista de rubros de la empresa por nombre: cada rubro activo con «Desactivar»; los desactivados quedan a la vista (no se borran) con la marca
 * «Desactivado» y sin botón. Sin ningún texto propio: todos llegan resueltos y son los aprobados. Nace vacía: no hay rubros sembrados.
 */
export function PantallaDeRubrosDeGasto({
  rubros,
  textos,
  accionDeAlta,
  accionDeDesactivar,
}: PropsDePantallaDeRubrosDeGasto) {
  return (
    <div className={estilos["raiz"]}>
      <FormularioDeNuevoRubro
        accion={accionDeAlta}
        etiqueta={textos.nuevo}
        guardar={textos.guardar}
      />
      <Pila separacion={3}>
        <ul className={estilos["lista"]} aria-label={textos.titulo}>
          {rubrosEnOrdenDeLista(rubros).map((rubro) => (
            <li key={rubro.id} className={estilos["fila"]}>
              <span
                className={`${estilos["nombre"] ?? ""} ${rubro.activo ? "" : (estilos["desactivado"] ?? "")}`.trim()}
              >
                {rubro.nombre}
              </span>
              {rubro.activo ? (
                <FormularioDeDesactivarRubro
                  accion={accionDeDesactivar(rubro)}
                  desactivar={textos.desactivar}
                />
              ) : (
                <Insignia tono="neutro">{textos.desactivado}</Insignia>
              )}
            </li>
          ))}
        </ul>
      </Pila>
    </div>
  );
}
