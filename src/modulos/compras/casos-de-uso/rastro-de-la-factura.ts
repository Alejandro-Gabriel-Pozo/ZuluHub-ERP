/**
 * EL RASTRO DE UNA FACTURA (vive con los casos de uso, no en el dominio: las consultas no importan dominio) (dueño, 17/12/2026: arriba de la pantalla de la factura, con quién y cuándo, para que nadie toque un pago sin que se vea). Función pura: junta lo que ya guardan las tablas de Compras (la carga
 * y la anulación de la factura, sus correcciones, sus pedidos de pago y los correos de cada pedido, su pago y su conciliación) en una lista de hechos, del más nuevo al más viejo, y decide en UN solo lugar qué ve cada vista:
 *  · `COMPLETA` (quien tiene `pedidos_de_pago.ver`: gerente y administrador): todos los hechos, cada uno con la persona que lo hizo (su identificador: los nombres los resuelve la pantalla).
 *  · `DEL_EMPLEADO` (solo lectura, DEC-COM-198): únicamente el resultado: si hay pedido, el pago y la conciliación, con su fecha. La persona SOLO en el hecho PEDIDO_DE_PAGO («quién pidió», DEC-COM-200) y en FACTURA_CARGADA («cargada por», DEC-COM-202); en el resto SIN persona, SIN correo ni intentos de envío, SIN destinatario, SIN nota, SIN token y sin las
 *    correcciones. Arranca CERRADA: sumar algo más es una decisión del dueño.
 * El filtro vive acá, nunca en la pantalla. Sin reloj ni azar: las fechas entran ya leídas.
 */
export type TipoDeHecho =
  | "FACTURA_CARGADA"
  | "FACTURA_ANULADA"
  | "CORRECCION"
  | "PEDIDO_DE_PAGO"
  | "PEDIDO_ANULADO"
  | "CORREO_DEL_PEDIDO"
  | "PAGO_DECLARADO"
  | "PAGO_ANULADO"
  | "CONCILIACION"
  | "CONCILIACION_ANULADA";

export type VistaDelRastro = "COMPLETA" | "DEL_EMPLEADO";

/** Un hecho tal como lo leen las tablas: con su persona (`null` si lo hizo el sistema, como un intento de correo) y sus datos. El filtro por vista lo hace `armarElRastro`. */
export type HechoLeido = Readonly<{
  tipo: TipoDeHecho;
  cuando: Date;
  persona: string | null;
  /** El número visible del pedido (`PEDIDO_*`, `CORREO_DEL_PEDIDO`). */
  numeroDelPedido?: number;
  /** El pedido que se puede anular desde la factura (`PEDIDO_DE_PAGO`): su correo falló de forma definitiva y no está anulado. */
  pedidoParaAnular?: string;
  /** Cómo terminó un intento de correo y cuál fue (`CORREO_DEL_PEDIDO`). */
  resultadoDelCorreo?: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  intentoDelCorreo?: number;
  /** El día del pago (`PAGO_DECLARADO`, `AAAA-MM-DD`). */
  fechaDePago?: string;
}>;

export type HechoDelRastro = Readonly<{
  tipo: TipoDeHecho;
  /** ISO 8601. */
  cuando: string;
  /** En la vista completa; para el empleado, solo en PEDIDO_DE_PAGO (DEC-COM-200). */
  persona?: string;
  numeroDelPedido?: number;
  /** Solo en la vista completa. */
  pedidoParaAnular?: string;
  resultadoDelCorreo?: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  intentoDelCorreo?: number;
  fechaDePago?: string;
}>;

/** Los hechos donde el empleado ve la persona (DEC-COM-200: «quién pidió» el pago). Lista de lo PERMITIDO. */
const CON_PERSONA_PARA_EL_EMPLEADO: ReadonlySet<TipoDeHecho> = new Set<TipoDeHecho>([
  "PEDIDO_DE_PAGO",
  // SUPUESTO (DEC-COM-202): «Cargada por» lo ve también el empleado, con la persona (el dueño pidió «Cargada por», 18/12/2026; que el empleado vea quién es supuesto del orquestador, pendiente del dueño).
  "FACTURA_CARGADA",
]);

/** Lo que ve el empleado: lo que cuenta como «resultado». Lista de lo PERMITIDO. */
const PERMITIDOS_AL_EMPLEADO: ReadonlySet<TipoDeHecho> = new Set<TipoDeHecho>([
  "FACTURA_CARGADA",
  "PEDIDO_DE_PAGO",
  "PEDIDO_ANULADO",
  "PAGO_DECLARADO",
  "PAGO_ANULADO",
  "CONCILIACION",
  "CONCILIACION_ANULADA",
]);

export function armarElRastro(
  hechos: readonly HechoLeido[],
  vista: VistaDelRastro,
): readonly HechoDelRastro[] {
  const visibles =
    vista === "COMPLETA" ? hechos : hechos.filter((h) => PERMITIDOS_AL_EMPLEADO.has(h.tipo));
  return [...visibles]
    .sort((a, b) => b.cuando.getTime() - a.cuando.getTime())
    .map((h): HechoDelRastro => {
      const salida: {
        -readonly [K in keyof HechoDelRastro]: HechoDelRastro[K];
      } = { tipo: h.tipo, cuando: h.cuando.toISOString() };
      const veLaPersona = vista === "COMPLETA" || CON_PERSONA_PARA_EL_EMPLEADO.has(h.tipo);
      if (veLaPersona && h.persona !== null) salida.persona = h.persona;
      if (h.numeroDelPedido !== undefined) salida.numeroDelPedido = h.numeroDelPedido;
      if (vista === "COMPLETA") {
        if (h.pedidoParaAnular !== undefined) salida.pedidoParaAnular = h.pedidoParaAnular;
        if (h.resultadoDelCorreo !== undefined) salida.resultadoDelCorreo = h.resultadoDelCorreo;
        if (h.intentoDelCorreo !== undefined) salida.intentoDelCorreo = h.intentoDelCorreo;
      }
      if (h.fechaDePago !== undefined) salida.fechaDePago = h.fechaDePago;
      return salida;
    });
}
