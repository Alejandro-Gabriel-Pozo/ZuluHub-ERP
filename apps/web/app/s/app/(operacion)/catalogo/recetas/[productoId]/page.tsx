import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { puedeEditarRecetas } from "../../../../../../../servidor/ofertas-de-stock";
import { cargarLaReceta, cargarLaRecetaDeLaSucursal } from "../../../../../../../servidor/recetas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLaReceta } from "../../../../../../../ui/plantillas/recetas/modelo-de-receta";
import { volverALaCentralAccion } from "../../../../acciones-de-recetas";
import { PantallaDeUnaReceta } from "../../../../../../../ui/plantillas/recetas/PantallaDeUnaReceta";

type PropsDePagina = Readonly<{ params: Promise<{ productoId: string }> }>;

// `/catalogo/recetas/[productoId]`: la receta vigente de un producto (maqueta `receta.html`, 15/11/2026). El id de la dirección es lo único que viene del navegador: un producto que no
// es de la empresa, no lleva receta o está mal escrito sale como el genérico y no dice cuál de los casos es. Un producto de la empresa sin receta dice «Este producto no tiene receta».
// Los costos salen solo con `costos.ver`. Solo lectura; sin entrada en el menú propia: se llega desde la lista.
export default async function PaginaDeUnaReceta({ params }: PropsDePagina) {
  const { productoId } = await params;
  return pantallaDeOperacion({ titulo: "receta.pantalla.recetas" }, async ({ contexto }) => {
    // Con una sucursal con la que trabajar, la receta es la que rige en ella (propia o de la central); sin sucursal que rija, la de la central, como siempre.
    const deLaSucursal = await cargarLaRecetaDeLaSucursal(contexto, productoId);
    if (!deLaSucursal.ok) return <ErrorDelDetalle error={deLaSucursal.error} />;
    if (deLaSucursal.dato !== null) {
      const sucursal = deLaSucursal.dato;
      const { rige, centralCambio, producto, ficha } = sucursal;
      // Ocultar no es autorizar: guardar y volver a la central vuelven a pasar por el guard con el alcance de la sucursal.
      const puede = (await puedeEditarRecetas(contexto)) && sucursal.puedeEditarLaPropia;
      const receta = armarLaReceta(
        { producto, ficha },
        {
          editar: (await puedeEditarRecetas(contexto)) && (sucursal.puedeEditarLaCentral || puede),
          volver: puede,
        },
        {},
        ficha === null
          ? null
          : {
              rige,
              centralCambio,
              central: { origen: sucursal.origenNumero, ultima: sucursal.ultimaCentral },
            },
      );
      return conTitulo(
        receta.titulo,
        <PantallaDeUnaReceta
          receta={receta}
          accionVolver={volverALaCentralAccion.bind(null, {
            productoId: producto.id,
            versionEsperada: sucursal.ultimaPropia,
          })}
        />,
      );
    }
    const respuesta = await cargarLaReceta(contexto, productoId);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    if (respuesta.dato === null) {
      return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
    }
    const receta = armarLaReceta(respuesta.dato, { editar: await puedeEditarRecetas(contexto) });
    return conTitulo(receta.titulo, <PantallaDeUnaReceta receta={receta} />);
  });
}
