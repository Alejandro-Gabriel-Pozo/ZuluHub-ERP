import { avisoDelPermisoQueFalta } from "../../../../../../servidor/aviso-del-permiso-que-falta";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  ofertaDelPortal,
  tieneReservasActivas,
} from "../../../../../../servidor/ofertas-de-vidriera";
import { cargarElSitio, nuevaClaveDeSitio } from "../../../../../../servidor/sitio";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { Texto } from "../../../../../../ui/primitivas/Texto";
import { RUTA_DEL_PORTAL } from "../../../../../../ui/plantillas/portal/modelo-de-portal";
import { armarElSitio } from "../../../../../../ui/plantillas/sitio/modelo-de-sitio";
import { PantallaDeSitio } from "../../../../../../ui/plantillas/sitio/PantallaDeSitio";
import {
  guardarElSitioAccion,
  mostrarElAlojamientoAccion,
  publicarElSitioAccion,
} from "../../../acciones-de-sitio";

// `/catalogo/sitio`: el sitio de la EMPRESA en su dominio. Ver exige `vidrieras.ver` y cambiar algo, `vidrieras.administrar_portal` (lo deciden la consulta y los casos de
// uso). La página liga a cada acción lo que vio (el sitio y su versión): el doble toque no duplica y dos cambios a la vez no se pisan.
export default async function PaginaDelSitio() {
  return pantallaDeOperacion({ titulo: "sitio.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarElSitio(contexto);
    // Entrando por la dirección sin poder mirar, se dice qué permiso falta y a quién pedirlo.
    if (!respuesta.ok) {
      return respuesta.error.codigo === "SIN_PERMISO" ? (
        <Texto>{avisoDelPermisoQueFalta([], ["vidrieras.ver"])}</Texto>
      ) : (
        <ErrorDelDetalle error={respuesta.error} />
      );
    }
    const { sitio } = respuesta.dato;
    const puede = (await ofertaDelPortal(contexto)).guardar;
    return (
      <PantallaDeSitio
        sitio={armarElSitio(
          respuesta.dato,
          puede,
          RUTA_DEL_PORTAL,
          await tieneReservasActivas(contexto),
        )}
        avisoDePermiso={
          puede ? null : avisoDelPermisoQueFalta([], ["vidrieras.administrar_portal"])
        }
        version={sitio?.version ?? 0}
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
        accionDeAlojamiento={
          sitio === null
            ? null
            : mostrarElAlojamientoAccion.bind(null, {
                mostrar: !sitio.mostrarAlojamiento,
                versionEsperada: sitio.version,
              })
        }
      />
    );
  });
}
