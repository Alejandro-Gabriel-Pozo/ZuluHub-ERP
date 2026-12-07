import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { nuevaClaveDeFamilia } from "../../../../../../../servidor/nombre-de-familia";
import { puedeEditarProductos } from "../../../../../../../servidor/ofertas-de-catalogo";
import { FormularioDeNombreDeFamilia } from "../../../../../../../ui/plantillas/catalogo/FormularioDeNombreDeFamilia.cliente";
import { armarElFormularioDeNombreDeFamilia } from "../../../../../../../ui/plantillas/catalogo/modelo-de-nombre-de-familia";
import { crearFamiliaAccion } from "../../../../acciones-de-nombre-de-familia";

// `/catalogo/familias/nueva`: el alta de una familia de productos («Nueva familia»; el mismo formulario del nombre que «Nueva sección»). Nada viene del navegador más que lo que se escribe: la empresa
// y la persona las pone el servidor y el permiso (`productos.editar`) y el módulo en desarrollo los decide el caso de uso. La página fija UNA clave de creación al abrirse y la liga a la acción: el
// doble toque y el reintento son una sola alta; recargar la página es otro intento. «Guardar» sale apagado sin `productos.editar` (`puedeEditarProductos`, cierra ante la duda).
export default async function PaginaDeLaFamiliaNueva() {
  return pantallaDeOperacion({ titulo: "catalogo.familia.nueva" }, async ({ contexto }) => (
    <FormularioDeNombreDeFamilia
      formulario={armarElFormularioDeNombreDeFamilia(null, await puedeEditarProductos(contexto))}
      accion={crearFamiliaAccion.bind(null, nuevaClaveDeFamilia())}
    />
  ));
}
