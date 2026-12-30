import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): las ofertas del módulo «Comprobantes de venta cargados» (CVC-3a-2): qué se le ofrece a la persona en «Administrar» y en sus dos pantallas.
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { OfertasDeVentasCargadas } from "../ui/plantillas/ventas-cargadas/modelo-de-ventas-cargadas";
import { permisosDeLaPersona } from "./permisos-de-la-persona";

/**
 * Lo que el SERVIDOR deja hacer hoy según `permisosDelActor` (una lectura por pedido, el mismo cálculo que el guard): mirar (`ventas_cargadas.ver`, los tres roles: DEC-CVC-034), administrar los puntos de
 * venta externos (`ventas_cargadas.administrar_puntos_de_venta`) y administrar los conceptos (`ventas_cargadas.administrar_conceptos`; gerente y administrador). Con el módulo en desarrollo o no activo la lista no
 * trae sus acciones: todo apagado. Sin permisos leídos, todo apagado (ante la duda el sistema cierra). Previene: ofrecer un botón o un formulario que el guard va a rechazar. Es solo una ayuda: cada acción vuelve
 * a pasar por el guard dentro de su transacción. Chequeo: `test/web/ventas-cargadas-ofertas.test.ts`.
 */
export async function ofertasDeVentasCargadas(
  contexto: ContextoOperativo,
): Promise<OfertasDeVentasCargadas> {
  const permisos = await permisosDeLaPersona(contexto);
  const puede = (accion: ClaveAccion): boolean =>
    permisos !== null && permisos.acciones.includes(accion);
  return {
    ver: puede("ventas_cargadas.ver"),
    cargar: puede("ventas_cargadas.cargar"),
    corregir: puede("ventas_cargadas.corregir"),
    importar: puede("ventas_cargadas.importar"),
    exportar: puede("ventas_cargadas.exportar"),
    anular: puede("ventas_cargadas.anular"),
    vincularCobros: puede("ventas_cargadas.vincular_cobros"),
    administrarPuntos: puede("ventas_cargadas.administrar_puntos_de_venta"),
    administrarConceptos: puede("ventas_cargadas.administrar_conceptos"),
  };
}
