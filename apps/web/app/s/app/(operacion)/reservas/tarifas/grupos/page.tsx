import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLosGrupos } from "../../../../../../../servidor/grupos-de-sucursales";
import {
  ofertaDe,
  permisosDeLaPersona,
} from "../../../../../../../servidor/permisos-de-la-persona";
import { nuevaClaveDeReservas } from "../../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLosGrupos } from "../../../../../../../ui/plantillas/reservas/modelo-de-grupos";
import { PantallaDeGrupos } from "../../../../../../../ui/plantillas/reservas/PantallaDeGrupos";
import { RUTA_DE_TARIFAS } from "../../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import {
  crearGrupoAccion,
  darDeBajaGrupoAccion,
  editarGrupoAccion,
} from "../../../../acciones-de-grupos";

// `/reservas/tarifas/grupos` (DEC-CAT-100): los grupos de sucursales de la empresa. La empresa y la persona salen de la sesión; el permiso (`sucursales.ver`) lo decide la consulta.
export default async function PaginaDeGrupos() {
  return pantallaDeOperacion({ titulo: "reservas.grupos.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLosGrupos(contexto);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const permisos = await permisosDeLaPersona(contexto);
    // Sin permisos leídos no se ofrece nada; el servidor vuelve a decidir en cada acción.
    const puedeEditar = permisos !== null && ofertaDe("sucursales.editar", permisos).permitida;
    const clave = nuevaClaveDeReservas();
    return (
      <PantallaDeGrupos
        grupos={armarLosGrupos(respuesta.dato, puedeEditar)}
        volver={{ href: RUTA_DE_TARIFAS, texto: texto({}, "reservas.tarifas.titulo") }}
        claveDeCreacion={clave}
        crear={crearGrupoAccion.bind(null, clave)}
        editar={(id, version) => editarGrupoAccion.bind(null, id, version)}
        darDeBaja={(id, version) => darDeBajaGrupoAccion.bind(null, id, version)}
      />
    );
  });
}
