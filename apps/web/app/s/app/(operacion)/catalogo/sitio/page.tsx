import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertaDelPortal } from "../../../../../../servidor/ofertas-de-vidriera";
import { cargarElSitio, nuevaClaveDeSitio } from "../../../../../../servidor/sitio";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { RUTA_DEL_PORTAL } from "../../../../../../ui/plantillas/portal/modelo-de-portal";
import { armarElSitio } from "../../../../../../ui/plantillas/sitio/modelo-de-sitio";
import { PantallaDeSitio } from "../../../../../../ui/plantillas/sitio/PantallaDeSitio";
import { guardarElSitioAccion, publicarElSitioAccion } from "../../../acciones-de-sitio";

// `/catalogo/sitio`: el sitio de la EMPRESA en su dominio. Ver exige `vidrieras.ver` y cambiar algo, `vidrieras.administrar_portal` (lo deciden la consulta y los casos de
// uso). La página liga a cada acción lo que vio (el sitio y su versión): el doble toque no duplica y dos cambios a la vez no se pisan.
export default async function PaginaDelSitio() {
  return pantallaDeOperacion({ titulo: "sitio.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarElSitio(contexto);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const { sitio } = respuesta.dato;
    const puede = (await ofertaDelPortal(contexto)).guardar;
    return (
      <PantallaDeSitio
        sitio={armarElSitio(respuesta.dato, puede, RUTA_DEL_PORTAL)}
        accionDeGuardar={guardarElSitioAccion.bind(null, {
          sitioId: sitio === null ? nuevaClaveDeSitio() : sitio.id,
          versionEsperada: sitio === null ? null : sitio.version,
        })}
        accionDePublicar={
          sitio === null
            ? null
            : publicarElSitioAccion.bind(null, {
                publicado: !sitio.publicado,
                versionEsperada: sitio.version,
              })
        }
      />
    );
  });
}
