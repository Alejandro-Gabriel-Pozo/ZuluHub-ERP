import { conTitulo, pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { cargarLaFamilia } from "../../../../../../../../servidor/familia";
import { puedeEditarProductos } from "../../../../../../../../servidor/ofertas-de-catalogo";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeNombreDeFamilia } from "../../../../../../../../ui/plantillas/catalogo/FormularioDeNombreDeFamilia.cliente";
import { armarElFormularioDeNombreDeFamilia } from "../../../../../../../../ui/plantillas/catalogo/modelo-de-nombre-de-familia";
import { renombrarFamiliaAccion } from "../../../../../acciones-de-nombre-de-familia";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/catalogo/familias/[id]/nombre`: renombrar una familia de productos: el mismo formulario del alta con el nombre actual. El id de la dirección es lo único que viene del navegador: una familia que
// no es de la empresa sale como el genérico. La acción lleva la versión que se vio: si otra persona la cambió antes, el servidor rechaza. «Guardar» sale apagado sin `productos.editar`
// (`puedeEditarProductos`, cierra ante la duda).
export default async function PaginaDelNombreDeUnaFamilia({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "catalogo.familia.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaFamilia(contexto, id);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const familia = respuesta.dato;
    return conTitulo(
      familia.nombre,
      <FormularioDeNombreDeFamilia
        key={`${familia.id}-${String(familia.version)}`}
        formulario={armarElFormularioDeNombreDeFamilia(
          familia,
          await puedeEditarProductos(contexto),
        )}
        accion={renombrarFamiliaAccion.bind(null, familia.id, familia.version)}
      />,
    );
  });
}
