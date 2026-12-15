import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeVentasCargadas } from "../../../../../../servidor/ofertas-de-venta_sin_emision";
import {
  cargarLosConceptosDeVentaCargada,
  nuevoIdDeAltaDeVentaCargada,
} from "../../../../../../servidor/ventas-cargadas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeConceptosDeVentaCargada } from "../../../../../../ui/plantillas/ventas-cargadas/PantallaDeConceptosDeVentaCargada";
import { textosDeVentasCargadas } from "../../../../../../ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas";
import {
  crearConceptoAccion,
  desactivarConceptoAccion,
} from "../../../acciones-de-ventas-cargadas";

// `/ventas-cargadas/conceptos`: «Conceptos» (CVC-3a-2): la lista de conceptos y, para quien los administra (`ventas_cargadas.administrar_conceptos`: gerente y administrador), el alta y «Desactivar». Mirar es de
// `ventas_cargadas.ver` (los tres roles, DEC-CVC-034): sin ella la lectura rechaza y sale el genérico. El operador ve la lista de solo lectura. La página fija UN id de alta al abrirse y lo liga a la acción: el doble
// toque y el reintento son un solo alta; recargar la página es otro intento. «Desactivar» lleva el concepto y la versión que se vio, ligados a su acción. No lleva nada de la dirección.
export default async function PaginaDeConceptosDeVentaCargada() {
  return pantallaDeOperacion(
    { titulo: "ventas_cargadas.conceptos.titulo" },
    async ({ contexto }) => {
      const conceptos = await cargarLosConceptosDeVentaCargada(contexto);
      if (!conceptos.ok) return <ErrorDelDetalle error={conceptos.error} />;
      const ofertas = await ofertasDeVentasCargadas(contexto);
      return (
        <PantallaDeConceptosDeVentaCargada
          conceptos={conceptos.dato}
          textos={textosDeVentasCargadas()}
          accionDeAlta={
            ofertas.administrarConceptos
              ? crearConceptoAccion.bind(null, nuevoIdDeAltaDeVentaCargada())
              : null
          }
          accionDeDesactivar={
            ofertas.administrarConceptos
              ? (concepto) => desactivarConceptoAccion.bind(null, concepto.id, concepto.version)
              : null
          }
        />
      );
    },
  );
}
