import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLaFamilia } from "../../../../../../../servidor/familia";
import { seVeElModulo } from "../../../../../../../servidor/permisos-de-la-persona";
import { puedeEditarProductos } from "../../../../../../../servidor/ofertas-de-catalogo";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLaFichaDeFamilia } from "../../../../../../../ui/plantillas/catalogo/modelo-de-familia";
import { PantallaDeLaFamilia } from "../../../../../../../ui/plantillas/catalogo/PantallaDeLaFamilia";
import {
  cambiarNombreEnLaFamiliaAccion,
  guardarInterruptoresDeFamiliaAccion,
  quitarProductoDeFamiliaAccion,
} from "../../../../acciones-de-familia";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/catalogo/familias/[id]`: la ficha de una familia de productos (maqueta `familias.html`, vista «Ficha»). Abrirla solo lee. El id de la dirección es lo único que viene del navegador: una familia que
// no está entre las de la empresa (ajena, inexistente, mal escrita) sale como el genérico, sin decir cuál. La familia y la versión que se vio se ligan a las acciones con `bind` (Next las cifra);
// el permiso (`productos.ver`) lo decide la consulta y el de cambiar (`productos.editar`) el caso de uso al enviar: la página solo apaga o no ofrece los botones sin permiso.
export default async function PaginaDeLaFamilia({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "catalogo.familia.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLaFamilia(contexto, id);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const ficha = armarLaFichaDeFamilia(
      respuesta.dato,
      await puedeEditarProductos(contexto),
      {},
      await seVeElModulo(contexto, "vidriera"),
    );
    return conTitulo(
      ficha.nombre,
      <PantallaDeLaFamilia
        ficha={ficha}
        accionDeInterruptores={guardarInterruptoresDeFamiliaAccion.bind(
          null,
          ficha.id,
          ficha.version,
        )}
        accionesDeQuitar={Object.fromEntries(
          ficha.miembros.map((m) => [
            m.productoId,
            quitarProductoDeFamiliaAccion.bind(null, ficha.id, m.productoId, ficha.version),
          ]),
        )}
        accionesDeNombre={Object.fromEntries(
          ficha.miembros.map((m) => [
            m.productoId,
            cambiarNombreEnLaFamiliaAccion.bind(null, ficha.id, m.productoId, ficha.version),
          ]),
        )}
      />,
    );
  });
}
