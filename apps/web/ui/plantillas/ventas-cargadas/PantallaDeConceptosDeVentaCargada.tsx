import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Pila } from "../../primitivas/Pila";
import { FormularioDeDesactivarRubro } from "../compras/rubros/FormularioDeDesactivarRubro.cliente";
import { FormularioDeNuevoConcepto } from "./FormularioDeNuevoConcepto.cliente";
import {
  conceptosEnOrdenDeLista,
  type ConceptoDeLaLista,
  type TextosDeVentasCargadas,
} from "./modelo-de-ventas-cargadas";
import estilos from "./VentasCargadas.module.css";

export type PropsDePantallaDeConceptosDeVentaCargada = Readonly<{
  conceptos: readonly ConceptoDeLaLista[];
  textos: TextosDeVentasCargadas;
  /** El alta con el id de este intento ya ligado; `null` = sin permiso de administrar los conceptos: solo lectura (sin «Nuevo concepto», sin «Guardar» y sin «Desactivar»). */
  accionDeAlta: AccionDeFormulario | null;
  /** La acción de desactivar de cada concepto activo, con el concepto y la versión que se vieron ya ligados; `null` = solo lectura. */
  accionDeDesactivar: ((concepto: ConceptoDeLaLista) => AccionDeFormulario) | null;
}>;

/**
 * «Conceptos» (CVC-3a-2): el alta arriba (solo con `ventas_cargadas.administrar_conceptos`) y debajo «Conceptos de la empresa»: cada concepto con su «Alícuota por defecto», y «Desactivar» si está activo y la
 * persona administra; los desactivados quedan a la vista (no se borran) con la marca «Desactivado» y sin botón. Lista vacía: «Todavía no hay conceptos. Creá el primero.» solo para quien puede crearlos. Mismas
 * reglas que «Rubros de gasto» de Compras; no hay «Reactivar» ni renombrar (la maqueta v14 no los trae).
 */
export function PantallaDeConceptosDeVentaCargada({
  conceptos,
  textos,
  accionDeAlta,
  accionDeDesactivar,
}: PropsDePantallaDeConceptosDeVentaCargada) {
  return (
    <div className={estilos["raiz"]}>
      {accionDeAlta === null ? null : (
        <FormularioDeNuevoConcepto accion={accionDeAlta} textos={textos} />
      )}
      <Pila separacion={3}>
        <h2>{textos.conceptosDeLaEmpresa}</h2>
        {conceptos.length === 0 && accionDeAlta !== null ? <p>{textos.vacioDeConceptos}</p> : null}
        <ul className={estilos["lista"]} aria-label={textos.conceptosDeLaEmpresa}>
          {conceptosEnOrdenDeLista(conceptos).map((concepto) => {
            const alicuota = textos.alicuotaEnLista[concepto.alicuotaPorDefecto] ?? null;
            return (
              <li key={concepto.id} className={estilos["fila"]}>
                <span
                  className={`${estilos["nombre"] ?? ""} ${concepto.activo ? "" : (estilos["desactivado"] ?? "")}`.trim()}
                >
                  {concepto.nombre}
                </span>
                {alicuota === null ? null : <span className={estilos["datos"]}>{alicuota}</span>}
                {concepto.activo ? (
                  accionDeDesactivar === null ? null : (
                    <FormularioDeDesactivarRubro
                      accion={accionDeDesactivar(concepto)}
                      desactivar={textos.desactivar}
                    />
                  )
                ) : (
                  <Insignia tono="neutro">{textos.desactivado}</Insignia>
                )}
              </li>
            );
          })}
        </ul>
      </Pila>
    </div>
  );
}
