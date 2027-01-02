/**
 * Los textos de las pantallas de «Agencias y comisiones» (DEC-RES-221). SUPUESTO (DEC-PAN-240): propuestos por la sesión, corregidos por Diseño 2 (la comisión dice su base y «liquidar» aclara que no registra
 * ningún pago) y aceptados por el orquestador; el dueño puede cambiarlos. Su propio archivo para que `catalogo-reservas.ts` no pase el tope de líneas.
 */
const ARCHIVO = "apps/web/ui/plantillas/agencias/textos-de-agencias.ts";
const usos = [{ como: "FUNCION", archivo: ARCHIVO, nombre: "textosDeAgencias" }] as const;
const DEL_MENU = [
  ...usos,
  { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
] as const;
const FUENTE = { decision: "DEC-PAN-240" } as const;
const t = (porDefecto: string) => ({ porDefecto, usos, fuente: FUENTE }) as const;
const e = (porDefecto: string) => ({ porDefecto, usos: ["DE_FICHA"], fuente: FUENTE }) as const;

export const TEXTOS_DE_AGENCIAS = {
  "agencias.titulo": { porDefecto: "Agencias", usos: DEL_MENU, fuente: FUENTE },
  "agencias.liquidaciones.titulo": {
    porDefecto: "Liquidaciones de agencias",
    usos: DEL_MENU,
    fuente: FUENTE,
  },
  "agencias.nueva": t("Nueva agencia"),
  "agencias.cliente": t("Cliente"),
  "agencias.elegir": t("Elegí una"),
  "agencias.nuevo_cliente": t("Nuevo cliente"),
  "agencias.porcentaje": t("Comisión (%)"),
  "agencias.guardar": t("Guardar"),
  "agencias.dar_de_baja": t("Dar de baja"),
  "agencias.reactivar": t("Reactivar"),
  "agencias.de_baja": t("Dada de baja"),
  "agencias.sin_liquidar": t("Habitaciones sin liquidar"),
  "agencias.vacio": t("No hay agencias."),
  "agencias.sin_nombre": t("Sin nombre"),
  "agencias.bloque.titulo": t("Agencia"),
  "agencias.bloque.habitacion": t("Habitación"),
  "agencias.bloque.toda": t("Toda la reserva"),
  "agencias.bloque.poner": t("Agregar agencia"),
  "agencias.bloque.quitar": t("Quitar agencia"),
  "agencias.bloque.sin_agencia": t("Sin agencia"),
  "agencias.bloque.estimada": t("Comisión estimada"),
  "agencias.bloque.liquidada": t("Liquidada"),
  "agencias.base": t("Comisión sobre el alojamiento, con IVA."),
  "agencias.agencia": t("Agencia"),
  "agencias.desde": t("Salida desde"),
  "agencias.hasta": t("Salida hasta"),
  "agencias.todas": t("Todas"),
  "agencias.alojamiento": t("Alojamiento"),
  "agencias.comision": t("Comisión"),
  "agencias.calculada": t("Comisión calculada"),
  "agencias.acordada": t("Comisión acordada"),
  "agencias.motivo": t("Motivo"),
  "agencias.no_es_pago": t("Queda anotada. No registra ningún pago."),
  "agencias.liquidar": t("Liquidar"),
  "agencias.nada": t("No hay habitaciones para liquidar."),
  "agencias.quedan_afuera": t("Quedan afuera (máximo 200 por vez)"),
  "agencias.historial": t("Historial"),
  "agencias.anotada": t("Liquidación anotada."),
  "agencias.habitaciones": t("Habitaciones"),
  "agencias.liquido": t("Liquidó"),
  "agencias.anulo": t("Anuló"),
  "agencias.sin_precio": t("Sin precio: cargalo en la reserva o quitale la agencia."),
  "agencias.sin_precio_cerrada": t("Sin precio: ya no se puede cargar. Quitale la agencia."),
  "agencias.anular": t("Anular liquidación"),
  "agencias.anulada": t("Anulada"),
  "agencias.anular_aviso": t(
    "Las habitaciones vuelven a la lista. Si ya le pagaste, el sistema no lo sabe.",
  ),
  "agencias.cambio_despues": t("Cambió después de liquidar. Hoy daría:"),
  "agencias.error.repetida": e("Ese cliente ya es una agencia."),
  "agencias.error.inactiva": e(
    "Esa agencia está dada de baja. Elegí otra o pedí que la reactiven.",
  ),
  "agencias.error.porcentaje": e("La comisión va de 0 a 100, con hasta dos decimales."),
  "agencias.error.cambio": e("Se cambió mientras la mirabas. Revisalo y probá de nuevo."),
  "agencias.error.reserva_no_vigente": e("Una reserva cancelada no lleva agencia."),
  "agencias.error.liquidada": e(
    "Ya está liquidada. La anula quien tenga «Anular liquidaciones de agencias».",
  ),
  "agencias.error.sin_habitaciones": e("No hay habitaciones para liquidar. Actualizá la lista."),
  "agencias.error.ya_liquidada": e("Otra persona ya liquidó alguna. Revisá y volvé a liquidar."),
  "agencias.error.sin_precio": e(
    "Una habitación no tiene precio y no se liquida. Revisá la lista.",
  ),
  "agencias.error.importe_cambio": e("El importe cambió. Revisalo y volvé a liquidar."),
  "agencias.error.motivo": e("Escribí el motivo del cambio."),
} as const;
