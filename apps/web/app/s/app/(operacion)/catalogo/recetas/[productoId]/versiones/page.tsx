import { errorDeCodigo } from "../../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import {
  cargarLaReceta,
  cargarLasVersionesDeLaReceta,
} from "../../../../../../../../servidor/recetas";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLasVersiones } from "../../../../../../../../ui/plantillas/recetas/modelo-de-versiones";
import { PantallaDeVersionesDeReceta } from "../../../../../../../../ui/plantillas/recetas/PantallaDeVersionesDeReceta";

type PropsDePagina = Readonly<{ params: Promise<{ productoId: string }> }>;

// `/catalogo/recetas/[productoId]/versiones`: las versiones de la receta de la central, de la más nueva a la más vieja (maqueta `receta.html`, 09/11/2026), con «Comparar» con la anterior. Solo
// lectura. El id de la dirección es lo único que viene del navegador: un producto ajeno, sin receta o mal escrito sale como el genérico. Los costos salen solo con `costos.ver`.
export default async function PaginaDeLasVersionesDeUnaReceta({ params }: PropsDePagina) {
  const { productoId } = await params;
  return pantallaDeOperacion({ titulo: "receta.edicion.versiones" }, async ({ contexto }) => {
    const receta = await cargarLaReceta(contexto, productoId);
    if (!receta.ok) return <ErrorDelDetalle error={receta.error} />;
    if (receta.dato === null) {
      return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
    }
    const versiones = await cargarLasVersionesDeLaReceta(contexto, productoId);
    if (!versiones.ok) return <ErrorDelDetalle error={versiones.error} />;
    return (
      <PantallaDeVersionesDeReceta
        versiones={armarLasVersiones(receta.dato.producto, versiones.dato)}
      />
    );
  });
}
