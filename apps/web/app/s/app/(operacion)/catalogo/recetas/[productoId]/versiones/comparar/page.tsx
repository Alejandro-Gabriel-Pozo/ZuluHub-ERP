import { errorDeCodigo } from "../../../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../../../pantallas/operacion";
import {
  cargarLaComparacionDeVersiones,
  cargarLaReceta,
} from "../../../../../../../../../servidor/recetas";
import { ErrorDelDetalle } from "../../../../../../../../../ui/patrones/ErrorDelDetalle";
import { leerLasVersionesAComparar } from "../../../../../../../../../ui/plantillas/recetas/filtros-de-recetas";
import { armarLaComparacion } from "../../../../../../../../../ui/plantillas/recetas/modelo-de-versiones";
import { PantallaDeCompararVersiones } from "../../../../../../../../../ui/plantillas/recetas/PantallaDeCompararVersiones";

type PropsDePagina = Readonly<{
  params: Promise<{ productoId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/catalogo/recetas/[productoId]/versiones/comparar?desde=&hasta=`: qué cambió entre dos versiones de la receta de la central y, con `costos.ver`, cuánto cambia el costo con los precios de hoy
// (maqueta `receta.html`, decisión 99). Solo lectura. Lo único que viene del navegador es el id y los dos números: una dirección sin ellos, un número mal escrito, una versión que no existe o un
// producto ajeno salen como el genérico, sin decir cuál de los casos es.
export default async function PaginaDeCompararVersiones({ params, searchParams }: PropsDePagina) {
  const { productoId } = await params;
  const pedidas = leerLasVersionesAComparar(await searchParams);
  return pantallaDeOperacion({ titulo: "receta.edicion.comparar" }, async ({ contexto }) => {
    if (pedidas === null) {
      return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
    }
    const receta = await cargarLaReceta(contexto, productoId);
    if (!receta.ok) return <ErrorDelDetalle error={receta.error} />;
    const comparacion = await cargarLaComparacionDeVersiones(contexto, { productoId, ...pedidas });
    if (!comparacion.ok) return <ErrorDelDetalle error={comparacion.error} />;
    if (receta.dato === null || comparacion.dato === null) {
      return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
    }
    return (
      <PantallaDeCompararVersiones
        comparacion={armarLaComparacion(receta.dato.producto, comparacion.dato)}
      />
    );
  });
}
