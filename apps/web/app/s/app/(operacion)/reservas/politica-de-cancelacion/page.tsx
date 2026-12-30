import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLaPolitica } from "../../../../../../servidor/politica-de-cancelacion";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeLaPolitica } from "../../../../../../ui/plantillas/reservas/PantallaDeLaPolitica.cliente";
import {
  guardarPoliticaAccion,
  verPoliticaAccion,
} from "../../../acciones-de-politica-de-cancelacion";

// `/reservas/politica-de-cancelacion`: la política de cancelación de la sucursal con la que se trabaja. La empresa, la persona y la sucursal las pone el servidor; el permiso
// (`estadias.configurar_cancelacion`) lo decide la consulta.
export default async function PaginaDeLaPoliticaDeCancelacion() {
  return pantallaDeOperacion({ titulo: "reservas.politica.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaPolitica(contexto);
    return respuesta.ok ? (
      <PantallaDeLaPolitica
        inicial={respuesta.dato}
        guardar={guardarPoliticaAccion}
        ver={verPoliticaAccion}
      />
    ) : (
      <ErrorDelDetalle error={respuesta.error} />
    );
  });
}
