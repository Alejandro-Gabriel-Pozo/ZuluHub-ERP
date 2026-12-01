import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeBuscadorDeCandidatos } from "./FormularioDeBuscadorDeCandidatos.cliente";
import { ListaDeCandidatos } from "./ListaDeCandidatos.cliente";
import estilos from "./PantallasDeSecciones.module.css";
import type { CandidatosDeFamiliaArmados } from "./modelo-de-familia";

export type PropsDePantallaDeAgregarAFamilia = Readonly<{
  candidatos: CandidatosDeFamiliaArmados;
  /** `agregarProductoAFamiliaAccion` ya ligada a la familia y a la versión que se vieron; el producto tocado viaja en `agregar`. */
  accion: AccionDeFormulario;
}>;

/**
 * «Agregar producto» a una familia (maqueta `familias.html`): el buscador, los productos que se pueden elegir y «Cancelar», que vuelve a la ficha. Es la misma pantalla que usa «Secciones» para
 * agregar un producto (una regla, un lugar): el buscador y la lista de candidatos son los mismos componentes. Un candidato que falta completar se ve pero no se elige. Una lista vacía no dice nada.
 * El `h1` («Agregar producto») lo pone el armazón.
 */
export function PantallaDeAgregarAFamilia({
  candidatos,
  accion,
}: PropsDePantallaDeAgregarAFamilia) {
  return (
    <div className={estilos["raiz"]}>
      {/* La `key` reinicia el campo cuando cambia el texto de la dirección. */}
      <FormularioDeBuscadorDeCandidatos
        key={candidatos.buscador.valorInicial}
        buscador={candidatos.buscador}
      />
      <ListaDeCandidatos filas={candidatos.filas} accion={accion} />
      {candidatos.siguiente === null ? null : (
        <a className={estilos["secundario"]} href={candidatos.siguiente.href}>
          {candidatos.siguiente.texto}
        </a>
      )}
      <a className={estilos["secundario"]} href={candidatos.cancelar.href}>
        {candidatos.cancelar.texto}
      </a>
    </div>
  );
}
