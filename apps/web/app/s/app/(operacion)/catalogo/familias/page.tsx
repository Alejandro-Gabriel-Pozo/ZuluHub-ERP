import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasFamilias } from "../../../../../../servidor/familias";
import { puedeEditarProductos } from "../../../../../../servidor/ofertas-de-catalogo";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarElEnlaceDeNuevaFamilia,
  armarLaListaDeFamilias,
} from "../../../../../../ui/plantillas/catalogo/modelo-de-familias";
import { PantallaDeListaDeFamilias } from "../../../../../../ui/plantillas/catalogo/PantallaDeListaDeFamilias";
import { cambiarElEstadoDeLaFamiliaAccion } from "../../../acciones-de-familias";

// `/catalogo/familias`: las familias de productos de la empresa (maqueta `familias.html`, vista «Lista»). Abrirlo solo lee. La empresa y la persona salen de la sesión; el permiso (`productos.ver`)
// lo decide el servidor dentro de la consulta: sin permiso o con una falla sale el mensaje del catálogo, sin filas ni botones. Cada fila lleva «Desactivar» o «Reactivar»: la familia, la versión
// que se vio y el estado que se quiere los liga la página con `.bind`, y el permiso (`productos.editar`) lo vuelve a exigir el servidor al enviar.
export default async function PaginaDeFamilias() {
  return pantallaDeOperacion({ titulo: "catalogo.familia.titulo" }, async ({ contexto }) => {
    const familias = await cargarLasFamilias(contexto);
    if (!familias.ok) return <ErrorDelDetalle error={familias.error} />;
    const puedeEditar = await puedeEditarProductos(contexto);
    const filas = armarLaListaDeFamilias(familias.dato, puedeEditar);
    return (
      <PantallaDeListaDeFamilias
        filas={filas}
        acciones={Object.fromEntries(
          filas.map((f) => [
            f.id,
            cambiarElEstadoDeLaFamiliaAccion.bind(null, f.id, f.version, f.activaPedida),
          ]),
        )}
        nueva={armarElEnlaceDeNuevaFamilia(puedeEditar)}
      />
    );
  });
}
