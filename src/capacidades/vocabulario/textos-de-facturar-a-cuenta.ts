import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";
import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Facturar una venta a cuenta que se debe y compensarla solo con factura autorizada (A-78, puntos 10 y 11 y cita 3). Las dos frases del dueño son literales (DEC-FIS-150); las demás son supuestos
 * del orquestador, a confirmar por el dueño (DEC-FIS-151).
 */
const DEL_DUENO: FuenteDeTexto = { decision: "DEC-FIS-150" };
const DEL_ORQUESTADOR: FuenteDeTexto = { decision: "DEC-FIS-151" };
const AL_COMPENSAR: UsoDeTexto = {
  como: "FUNCION",
  archivo: "src/composicion/compensacion-web.ts",
  nombre: "compensarLasCuentas",
};
const AL_FACTURAR: UsoDeTexto = {
  como: "FUNCION",
  archivo: "src/composicion/facturar-tickets-web.ts",
  nombre: "ticketParaEmitir",
};
const DE_LA_HOJA: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-compensar.ts",
  nombre: "textosDeCompensar",
};
const conMarcador = <M extends string>(
  marcador: M,
  porDefecto: string,
  uso: UsoDeTexto,
  fuente: FuenteDeTexto,
) => ({ ...de(porDefecto, uso, fuente, 120), marcadores: [marcador] as const });
const de = (porDefecto: string, uso: UsoDeTexto, fuente: FuenteDeTexto, largoMaximo?: number) =>
  ({
    porDefecto,
    usos: [uso] as const,
    fuente,
    ...(largoMaximo === undefined ? {} : { largoMaximo }),
  }) as const;

/** La frase del dueño (A-79, punto 10) con el permiso que falte. */
const PEDILE = "Pedile a alguien con el permiso «{permiso}» que la facture.";
/** El mismo nombre que se ve en «Roles» (`roles.accion.comprobantes.emitir_ventas_impagas`; lo fija una prueba). */
export const NOMBRE_DEL_PERMISO_DE_FACTURAR_IMPAGAS = "Facturar ventas a cuenta sin cobrar";

/** El nombre del permiso en «Roles». */
export const TEXTOS_DEL_PERMISO_DE_FACTURAR_IMPAGAS = {
  "roles.accion.comprobantes.emitir_ventas_impagas": nombreDeAccionDeRol(
    NOMBRE_DEL_PERMISO_DE_FACTURAR_IMPAGAS,
    undefined,
    { decision: "DEC-FIS-152" },
  ),
  // El permiso de la opción «Facturar antes de cobrar» en «Configuración».
  "roles.accion.ventas.configurar": nombreDeAccionDeRol("Configurar ventas", undefined, {
    decision: "DEC-FIS-156",
  }),
} as const;

export const TEXTOS_DE_FACTURAR_A_CUENTA = {
  "ventas.error.compensar_sin_factura": conMarcador(
    "numero",
    "Ticket {numero}: Facturá primero esta venta. Después compensala.",
    AL_COMPENSAR,
    DEL_DUENO,
  ),
  "ventas.error.compensar_sin_autorizar": conMarcador(
    "numero",
    "Ticket {numero}: ARCA todavía no autorizó la factura. Compensala cuando la autorice.",
    AL_COMPENSAR,
    DEL_ORQUESTADOR,
  ),
  "ventas.error.compensar_factura_rechazada": conMarcador(
    "numero",
    "Ticket {numero}: ARCA rechazó la factura. Facturá de nuevo y después compensá.",
    AL_COMPENSAR,
    DEL_ORQUESTADOR,
  ),
  "ventas.error.compensar_factura_anulada": conMarcador(
    "numero",
    "Ticket {numero}: la factura se anuló. Facturá de nuevo y después compensá.",
    AL_COMPENSAR,
    DEL_ORQUESTADOR,
  ),
  "ventas.error.facturar_sin_cobrar_sin_permiso": de(
    PEDILE.replace("{permiso}", NOMBRE_DEL_PERMISO_DE_FACTURAR_IMPAGAS),
    AL_FACTURAR,
    DEL_DUENO,
    120,
  ),
  "ventas.error.ticket_no_facturable": de(
    "Esta venta no se puede facturar ahora. Si todavía no está cobrada, cobrala primero.",
    AL_FACTURAR,
    { decision: "DEC-FIS-157" },
    120,
  ),
  // SUPUESTO (DEC-CCL-072), los dos. El nombre del permiso es el de «Roles» (`roles.accion.devoluciones.registrar`).
  "ventas.error.ticket_con_devolucion": de(
    "Esta venta tiene una devolución y no se puede facturar de nuevo. Si la devolución fue un error, anulala desde el ticket.",
    AL_FACTURAR,
    { decision: "DEC-CCL-072" },
    160,
  ),
  "ventas.error.ticket_con_devolucion_sin_permiso": de(
    "Esta venta tiene una devolución y no se puede facturar de nuevo. Si fue un error, pedile a alguien con el permiso «Devolver dinero de un cobro» que la anule.",
    AL_FACTURAR,
    { decision: "DEC-CCL-072" },
    160,
  ),
  "cuenta_corriente.compensar.pedile_que_la_facture": conMarcador(
    "permiso",
    PEDILE,
    AL_COMPENSAR,
    DEL_DUENO,
  ),
  "cuenta_corriente.compensar.facturar": de("Facturar", DE_LA_HOJA, DEL_ORQUESTADOR),
  "cuenta_corriente.compensar.ver_comprobante": de("Ver comprobante", DE_LA_HOJA, DEL_ORQUESTADOR),
} as const;
