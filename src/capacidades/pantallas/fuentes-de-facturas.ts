/** De dónde sale cada texto de la ficha de «Facturas» (`ficha-de-facturas.ts`): quién lo decidió y dónde está. */
import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

export type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;

export const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño: textos del prototipo aprobado de compras (09/11/2026, compra.html), «Falta conciliar» y «Conciliada en parte» aprobados el 25/11/2026 y, para los nuevos, aceptación del orquestador por delegación de textos (DDD:173) con el chat del dueño del 25/11/2026 (DEC-0935)",
  donde:
    "Pedernal-docs 10-ux-ui, maquetas compra.html y compra-conciliar.html; 11-especificaciones/plan-de-pantallas-compras-4-2026-11-25.md §4 y §5; decisiones-del-dueno-2026-11.md filas 173 y 174",
};
export const USO = "apps/web/ui/plantillas/compras/facturas/";

export const DEL_HISTORIAL: FuenteDeTexto = {
  decidio:
    "el dueño pidió el historial arriba de la factura (17/12/2026); el orquestador aceptó el inventario, solo con palabras ya aprobadas (DEC-COM-201, filas 173 y 174 del 15/11/2026)",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-200 y DEC-COM-201",
};

export const DE_LOS_BUSCADORES: FuenteDeTexto = {
  decidio: "el dueño, hoja 4 del 22/12/2026, «3. A» y «4. A» (DEC-COM-217)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-217.json (hoja 4 del dueño; todavía no está en Pedernal-docs)",
};
export const DEL_PEDIDO: FuenteDeTexto = {
  decidio:
    "el dueño delegó textos y pantallas en el orquestador (filas 173 y 174); solo con palabras ya aprobadas: anular desde el historial el pedido de pago cuyo correo no salió (DEC-COM-214)",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-214",
};

export const DE_ANULAR_LA_FACTURA: FuenteDeTexto = {
  decidio:
    "el dueño delegó textos y pantallas en el orquestador (filas 173 y 174); solo con palabras ya aprobadas: anular desde el detalle una factura cargada sola (aprobado por el orquestador el 23/12/2026); y el dueño, ese día (respuesta «13 A»): cada botón de anular dice qué anula",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174",
};

export const DE_LA_DIFERENCIA: FuenteDeTexto = {
  decidio:
    "el dueño, 07/12/2026 (DEC-COM-175): la etiqueta «Motivo de la diferencia», obligatoria solo si la diferencia supera $ 1 por alícuota; maqueta `compras-motivo-de-la-diferencia.html` aprobada el 07/12/2026",
  donde:
    "Pedernal-docs, brief `PR-COM-02b-motivo-de-la-diferencia-en-pantalla.md` de Compras y maqueta `compras-motivo-de-la-diferencia.html` (10-ux-ui) (commit c430ba2); DEC-COM-175",
};

export const DE_SIN_DATOS_FISCALES: FuenteDeTexto = {
  decidio:
    "el dueño, 29/12/2026 (DEC-COM-272): lo cargado sin datos fiscales confirmados va marcado «Datos fiscales sin confirmar», queda en pendientes y se confirma después; el botón y la lista vacía van a su hoja",
  donde:
    "Pedernal-docs, acta del dueño A-116 punto 50 (29/12/2026); arquitectura/decisiones/registro/DEC-COM-272.json",
};

type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón no se ofrece (denegar por defecto); el servidor vuelve a decidir al actuar. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeFacturas = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige la lectura de cada ruta. */
  accesos: Readonly<Record<string, ClaveAccion>>;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<
    Record<
      | "FALTA_RECIBIR"
      | "FALTA_CONCILIAR"
      | "CONCILIADA_EN_PARTE"
      | "CONCILIADA"
      | "ANULADA"
      | "VACIA"
      | "SIN_PERMISO"
      | "ERROR",
      ClaveDeTexto
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;
