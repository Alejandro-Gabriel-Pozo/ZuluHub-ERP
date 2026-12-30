import type { DependenciasDeConsultasDeVentas } from "./contrato";
import { consultaDeInforme } from "./informe-de-anulaciones";
import { consultaDeCortesias } from "./informe-de-cortesias";
import type { ErrorDePeriodo } from "./periodo-del-informe";

/** Lo que la persona puede corregir desde los filtros de un informe (DEC-PAN-122). */
export type ErrorDeInforme = ErrorDePeriodo | "DEMASIADAS_ANULACIONES" | "DEMASIADAS_CORTESIAS";

/** Los informes por período de una sucursal, cada uno con su permiso propio (ver su archivo). */
export const consultasDeInformes = (dependencias: DependenciasDeConsultasDeVentas) => ({
  informeDeAnulaciones: consultaDeInforme(dependencias),
  informeDeCortesias: consultaDeCortesias(dependencias),
});
