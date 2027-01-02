import { TEXTOS_DE_ACCIONES_DE_ANULACIONES } from "./textos-de-acciones-de-anulaciones";
import { TEXTOS_DE_ACCIONES_DE_CORTESIAS } from "./textos-de-acciones-de-cortesias";
import { TEXTOS_DE_ACCIONES_DEL_CONTEO_CIEGO } from "./textos-del-conteo-ciego";
import { TEXTOS_DE_ACCIONES_DE_ARMADOS } from "./textos-de-acciones-de-armados";
import { TEXTOS_DE_ACCIONES_DE_CAJA_FUERTE } from "./textos-de-acciones-de-caja-fuerte";
import { TEXTOS_DE_ACCIONES_DE_COMPENSACION } from "./textos-de-acciones-de-compensacion";
import { TEXTOS_DE_ACCIONES_DE_MOTIVOS } from "./textos-de-acciones-de-motivos";
import { TEXTOS_DE_ACCIONES_DE_NOMBRE_PARA_MOSTRAR } from "./textos-de-acciones-de-nombre-para-mostrar";
import { TEXTOS_DE_ACCIONES_DE_ABONOS } from "./textos-de-acciones-de-abonos";
import { TEXTOS_DE_ACCIONES_DE_PRESUPUESTOS } from "./textos-de-acciones-de-presupuestos";
import { TEXTOS_DE_ACCIONES_DE_FACTURA_T } from "./textos-de-acciones-de-factura-t";
import { TEXTOS_DE_ACCIONES_DE_CONSULTAS } from "./textos-de-acciones-de-consultas";
import { TEXTOS_DE_ACCIONES_DE_TURNOS } from "./textos-de-acciones-de-turnos";
import { TEXTOS_DE_ACCIONES_DE_MESAS } from "./textos-de-acciones-de-mesas";
import { TEXTOS_DE_ACCIONES_DE_SENA } from "./textos-de-acciones-de-sena";
import { TEXTOS_DEL_PERMISO_DE_FACTURAR_IMPAGAS } from "./textos-de-facturar-a-cuenta";

/**
 * Los nombres de acciones de roles que viven en su propio archivo (uno por módulo o tramo), juntos: así `textos-de-acciones-de-roles.ts` (que está en el tope de 400 líneas) suma un archivo nuevo sin
 * crecer. Un archivo nuevo de nombres se suma acá, no allá.
 */
export const TEXTOS_DE_ACCIONES_DE_OTROS_MODULOS = {
  ...TEXTOS_DE_ACCIONES_DE_FACTURA_T,
  ...TEXTOS_DE_ACCIONES_DE_MESAS,
  ...TEXTOS_DEL_PERMISO_DE_FACTURAR_IMPAGAS,
  ...TEXTOS_DE_ACCIONES_DE_ARMADOS,
  ...TEXTOS_DE_ACCIONES_DE_ANULACIONES,
  ...TEXTOS_DE_ACCIONES_DE_CORTESIAS,
  ...TEXTOS_DE_ACCIONES_DE_COMPENSACION,
  ...TEXTOS_DE_ACCIONES_DE_CAJA_FUERTE,
  ...TEXTOS_DE_ACCIONES_DE_PRESUPUESTOS,
  ...TEXTOS_DE_ACCIONES_DE_ABONOS,
  ...TEXTOS_DE_ACCIONES_DE_MOTIVOS,
  ...TEXTOS_DE_ACCIONES_DE_NOMBRE_PARA_MOSTRAR,
  ...TEXTOS_DE_ACCIONES_DEL_CONTEO_CIEGO,
  ...TEXTOS_DE_ACCIONES_DE_SENA,
  ...TEXTOS_DE_ACCIONES_DE_CONSULTAS,
  ...TEXTOS_DE_ACCIONES_DE_TURNOS,
} as const;
