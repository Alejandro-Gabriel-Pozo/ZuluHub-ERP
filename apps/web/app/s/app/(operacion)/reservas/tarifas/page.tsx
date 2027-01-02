import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  ofertasDeReservas,
  pantallasVisiblesDeReservas,
} from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLosGrupos } from "../../../../../../servidor/grupos-de-sucursales";
import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { RUTA_DE_GRUPOS } from "../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import {
  cargarLasTarifas,
  cargarLosFeriados,
  cargarLosProductosParaTarifas,
} from "../../../../../../servidor/tarifas-de-reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLosFeriados } from "../../../../../../ui/plantillas/reservas/modelo-de-feriados";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-pestanas";
import { armarLasTarifas } from "../../../../../../ui/plantillas/reservas/modelo-de-tarifas";
import { PantallaDeTarifas } from "../../../../../../ui/plantillas/reservas/PantallaDeTarifas";
import { SeccionDeFeriados } from "../../../../../../ui/plantillas/reservas/SeccionDeFeriados";
import {
  agregarFeriadoAccion,
  crearTarifaAccion,
  darDeBajaFeriadoAccion,
} from "../../../acciones-de-tarifas";

// `/reservas/tarifas` (maqueta aprobada: DEC-RES-077): las tarifas de la sucursal con la que se trabaja. La empresa, la persona y la sucursal las pone el servidor; el permiso (`tarifas.ver`) y el
// módulo los decide la consulta. Los productos para el concepto base se leen solo con la oferta de crear; sin ellos (o ante un fallo) no se ofrece agregar. Las claves de cada alta se crean acá y
// viajan ligadas con `.bind`: un doble clic o un reintento son una sola tarifa.
export default async function PaginaDeTarifas() {
  return pantallaDeOperacion({ titulo: "reservas.tarifas.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarLasTarifas(contexto);
    let lista = null;
    let feriados = null;
    let grupos = null;
    if (respuesta.ok) {
      const ofertas = await ofertasDeReservas(contexto);
      const losFeriados = await cargarLosFeriados(contexto);
      feriados = losFeriados.ok ? (
        <SeccionDeFeriados
          feriados={armarLosFeriados(losFeriados.dato, ofertas)}
          clave={nuevaClaveDeReservas()}
          agregar={(clave) => agregarFeriadoAccion.bind(null, clave)}
          darDeBaja={(id) => darDeBajaFeriadoAccion.bind(null, id)}
        />
      ) : (
        <ErrorDelDetalle error={losFeriados.error} />
      );
      // El enlace sale con dos sucursales abiertas o más y para quien puede ver los grupos (la consulta lo vuelve a decidir).
      const losGrupos = await cargarLosGrupos(contexto);
      if (losGrupos.ok && losGrupos.dato.elegibles.length >= 2) {
        grupos = { href: RUTA_DE_GRUPOS, texto: texto({}, "reservas.grupos.titulo") };
      }
      const productos = ofertas.crearTarifa ? await cargarLosProductosParaTarifas(contexto) : null;
      lista = armarLasTarifas(
        respuesta.dato.tarifas,
        productos?.ok === true ? productos.dato : [],
        ofertas,
      );
    }
    return (
      <PantallaDeTarifas
        lista={lista}
        feriados={feriados}
        grupos={grupos}
        pestanas={armarLasPestanas("tarifas", await pantallasVisiblesDeReservas(contexto))}
        nuevaClave={nuevaClaveDeReservas}
        crear={(clave, claveDelConcepto) => crearTarifaAccion.bind(null, clave, claveDelConcepto)}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
