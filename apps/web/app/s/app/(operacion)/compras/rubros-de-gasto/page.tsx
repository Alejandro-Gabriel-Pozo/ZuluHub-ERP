import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLosRubrosDeGasto, nuevoIdDeRubro } from "../../../../../../servidor/rubros-de-gasto";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeRubrosDeGasto } from "../../../../../../ui/plantillas/compras/rubros/PantallaDeRubrosDeGasto";
import { textosDeRubrosDeGasto } from "../../../../../../ui/plantillas/compras/rubros/textos-de-rubros-de-gasto";
import { crearRubroAccion, desactivarRubroAccion } from "../../../acciones-de-rubros-de-gasto";

// `/compras/rubros-de-gasto`: «Rubros de gasto» (Compras GS-1): la lista de rubros, el alta y «Desactivar». Solo quien administra los rubros (`rubros_de_gasto.administrar`: gerente y administrador): para los demás
// la lectura rechaza y se ve el genérico, sin distinguir el motivo. No lleva nada de la dirección: la empresa y la persona las decide el servidor. La página fija UN id de alta al abrirse y lo liga a la acción:
// el doble toque y el reintento son un solo alta; recargar la página es otro intento. «Desactivar» lleva el rubro y la versión que se vio, ligados a su acción.
export default async function PaginaDeRubrosDeGasto() {
  return pantallaDeOperacion(
    { titulo: "compras.rubro.titulo", actual: "rubros-de-gasto" },
    async ({ contexto }) => {
      const rubros = await cargarLosRubrosDeGasto(contexto);
      if (!rubros.ok) return <ErrorDelDetalle error={rubros.error} />;
      return (
        <PantallaDeRubrosDeGasto
          rubros={rubros.dato}
          textos={textosDeRubrosDeGasto()}
          accionDeAlta={crearRubroAccion.bind(null, nuevoIdDeRubro())}
          accionDeDesactivar={(rubro) => desactivarRubroAccion.bind(null, rubro.id, rubro.version)}
        />
      );
    },
  );
}
