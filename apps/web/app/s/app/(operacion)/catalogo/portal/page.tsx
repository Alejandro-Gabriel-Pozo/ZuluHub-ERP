import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarElPortal, nuevaClaveDePortal } from "../../../../../../servidor/portal";
import { empresaDelPedido } from "../../../../../../servidor/sesion";
import { ofertaDelPortal } from "../../../../../../servidor/ofertas-de-vidriera";
import { armarElPortal } from "../../../../../../ui/plantillas/portal/modelo-de-portal";
import { PantallaDePortal } from "../../../../../../ui/plantillas/portal/PantallaDePortal";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { guardarElAspectoDelPortalAccion } from "../../../acciones-de-portal";

// `/catalogo/portal`: el portal de la vidriera de la EMPRESA (maqueta `portal-de-la-empresa.html`). Es de la empresa entera, no de una sucursal. Ver exige `vidrieras.ver` (lo decide la consulta) y cambiar
// algo, `vidrieras.administrar_portal` (lo decide el caso de uso); sin permiso o sin la perilla `vidriera_por_qr` sale el motivo del guard. La página fija UNA clave de creación al abrirse y liga a la acción
// el portal y su versión: el doble toque y el reintento son una sola alta.
export default async function PaginaDelPortal() {
  return pantallaDeOperacion({ titulo: "portal.titulo" }, async ({ contexto }) => {
    const { puerta } = await empresaDelPedido();
    const respuesta = await cargarElPortal(contexto, puerta.marca.hostDeApp);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const existente = respuesta.dato;
    const portal = armarElPortal(existente, await ofertaDelPortal(contexto));
    return (
      <PantallaDePortal
        portal={portal}
        accionDeGuardar={guardarElAspectoDelPortalAccion.bind(null, {
          portalId: existente === null ? nuevaClaveDePortal() : existente.id,
          versionEsperada: existente === null ? null : existente.version,
        })}
      />
    );
  });
}
