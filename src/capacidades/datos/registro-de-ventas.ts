import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos del módulo ventas del registro de datos (ver `registro.ts`), en su propio archivo para que dos ramas que suman datos de módulos distintos no toquen las mismas líneas. Un dato no
 * puede estar en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`). El tipo admite UN solo módulo por dato (`requiere.modulo`): por eso la cantidad de la venta es un
 * dato propio de ventas y no un propósito más de la `cantidad` de facturación.
 */

const REQUIERE_VENTAS = { modulo: "ventas", estadoDeEmpresa: ["ACTIVE"] } as const;
const HOJA = "apps/web/ui/plantillas/venta/HojaDeProducto.cliente.tsx";
const HOJA_DE_PROMOCION = "apps/web/ui/plantillas/venta/HojaDePromocion.cliente.tsx";
// La prueba del componente de elección arma el campo suelto: es el único lugar fuera de la hoja que lo pide.
const PRUEBA_DEL_GRUPO = "apps/web/ui/componentes/GrupoDeOpciones.test.tsx";
const CONTROL_DE_CANTIDAD = "apps/web/ui/plantillas/venta/ControlDeCantidad.cliente.tsx";
// SAL-C: anular un ítem ya enviado desde la ficha de la mesa del salón (cantidad y motivo).
const ANULAR_UN_ITEM_ENVIADO = "apps/web/ui/plantillas/salon/HojaDeAnularItem.cliente.tsx";
const QUITAR_CON_MOTIVO = "apps/web/ui/plantillas/salon/HojaDeQuitarConMotivo.cliente.tsx";
const CERRAR_SIN_CONSUMO = "apps/web/ui/plantillas/salon/HojaDeCerrarSinConsumo.cliente.tsx";
const FUENTE_DE_ANULAR_UN_ITEM =
  "Pedernal-docs/11-especificaciones/briefs/salon/SAL-C-cocina-e-impresion.md §1 y §3 (S6, anular un ítem ya enviado con motivo obligatorio y cantidad), decisión 155 de 11-especificaciones/decisiones-del-dueno-2026-11.md (con todo auditado: quién, cuándo y por qué) y la maqueta `salon.html` (carpeta de prototipos de Pedernal-docs 10-ux-ui, aprobada el 09/11/2026)";
const FUENTE_DE_LA_VENTA =
  "Pedernal-docs/11-especificaciones/servidor-del-mostrador-minimo.md §7 y la maqueta de venta rápida `venta-rapida-v4.html` (carpeta de prototipos de Pedernal-docs 10-ux-ui), tabla «Campos y sus datos»; decisiones 162 y 166 (cantidad: decimal exacto con paso mínimo) y fila 171 de 11-especificaciones/decisiones-del-dueno-2026-11.md";
const PROPOSITO = (para: string): Proposito => ({ para, fuente: FUENTE_DE_LA_VENTA });

// La pantalla «Cobrar» (hoja de cobro y resultado). Cada archivo declara qué dato pide; el dato de cada campo y su primitiva (una regla, un lugar) están abajo.
const FILA_DE_COBRO = "apps/web/ui/plantillas/cobrar/FilaDeCobro.cliente.tsx";
const DATOS_DEL_MEDIO = "apps/web/ui/plantillas/cobrar/DatosDelMedio.cliente.tsx";
const ANULAR_EL_TICKET = "apps/web/ui/plantillas/cobrar/AnularElTicket.cliente.tsx";
// SAL-E3: dividir por porcentaje dentro del cobro de una mesa (la hoja carga las filas de cobro).
const DIVIDIR_EN_EL_COBRO = "apps/web/ui/plantillas/cobrar/HojaDeDividirEnElCobro.cliente.tsx";
const FUENTE_DE_DIVIDIR_POR_PORCENTAJE =
  "Pedernal-docs/11-especificaciones/conceptos/dividir-la-cuenta.md (por porcentaje es un solo ticket con varios cobros) y dividir-y-unir-rehacer-maquetas.md §5, la decisión del dueño del 14/11/2026 (porcentaje con 2 decimales, un solo botón «Dividir la cuenta») y la maqueta `salon.html` (hoja «Por porcentaje», aprobada el 09/11/2026)";
const FUENTE_DEL_COBRO =
  "Pedernal-docs/11-especificaciones/conceptos/pantalla-cobrar.md y servidor-del-mostrador-minimo.md §7; la maqueta de venta rápida `venta-rapida-v4.html` (zona cobro, carpeta de prototipos de Pedernal-docs 10-ux-ui); decisión 129 (datos opcionales del cobro) y filas 171, 172 y 175 de 11-especificaciones/decisiones-del-dueno-2026-11.md";
const PROPOSITO_DEL_COBRO = (para: string): Proposito => ({ para, fuente: FUENTE_DEL_COBRO });

// El informe de anulaciones: los tres filtros (DEC-IDE-015). Qué sucursal y qué período valen lo decide la consulta.
const FORMULARIO_DE_ANULACIONES =
  "apps/web/ui/plantillas/anulaciones/FormularioDeAnulaciones.cliente.tsx";
const DE_ANULACIONES = (ficha: string, para: string) =>
  ({
    ficha,
    propositos: [
      {
        para,
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md, A-75 (el informe de anulaciones, aprobado por el dueño el 25/12/2026; DEC-IDE-015 y DEC-IDE-016); quién: informe_de_anulaciones.ver (gerente y administrador)",
      },
    ],
    consumidores: [FORMULARIO_DE_ANULACIONES],
    ponerPor: ["informe_de_anulaciones.ver"],
    requiere: REQUIERE_VENTAS,
  }) as const;

// El reporte de cortesías de ventas: los mismos tres filtros. Qué sucursal y qué período valen lo decide la consulta.
const DE_CORTESIAS = (ficha: string, para: string) =>
  ({
    ficha,
    propositos: [
      {
        para,
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md, A-117 (permiso propio, quién la hizo y reporte por usuario y día; DEC-VEN-182 y DEC-VEN-194); quién: informe_de_cortesias.ver",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/cortesias/FormularioDeCortesiasDeVentas.cliente.tsx"],
    ponerPor: ["informe_de_cortesias.ver"],
    requiere: REQUIERE_VENTAS,
  }) as const;

export const DATOS_DE_VENTAS = {
  "sucursal-del-reporte-de-cortesias": DE_CORTESIAS(
    "src/modulos/ventas/consultas/informe-de-cortesias.ts",
    "Sucursal cuyas cortesías se miran: una sola, de las que el alcance de la persona deja ver; por defecto la elegida en el dispositivo.",
  ),
  "fecha-desde-del-reporte-de-cortesias": DE_CORTESIAS(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Primer día (inclusive) del período del reporte de cortesías.",
  ),
  "fecha-hasta-del-reporte-de-cortesias": DE_CORTESIAS(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Último día (inclusive) del período del reporte de cortesías; el período más largo lo impone el servidor.",
  ),
  "sucursal-del-informe-de-anulaciones": DE_ANULACIONES(
    "src/modulos/ventas/consultas/informe-de-anulaciones.ts",
    "Sucursal cuyo informe de anulaciones se mira: una sola, de las que el alcance de la persona deja ver; por defecto la elegida en el dispositivo.",
  ),
  "fecha-desde-del-informe-de-anulaciones": DE_ANULACIONES(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Primer día (inclusive) del período del informe de anulaciones.",
  ),
  "fecha-hasta-del-informe-de-anulaciones": DE_ANULACIONES(
    "src/primitivas/tiempo/fecha-civil.ts",
    "Último día (inclusive) del período del informe de anulaciones; el período más largo lo impone el servidor.",
  ),
  "importe-al-cargar-a-la-habitacion": {
    // Dinero como texto decimal: la forma la da el importe exacto; que sea mayor que cero y quién puede lo decide el caso de uso.
    ficha: "src/primitivas/dinero/importe.ts",
    propositos: [
      {
        para: "El importe por unidad con el que se carga a la habitación un producto que tiene precio, en la hoja «Elegí la habitación».",
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md, A-126 punto 9 (dueño, 01/01/2027; DEC-VEN-196)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/cobrar/ImporteAlCargar.cliente.tsx"],
    ponerPor: ["estadias.cambiar_importe_al_cargar"],
    requiere: REQUIERE_VENTAS,
  },
  "cantidad-de-venta": {
    ficha: "src/primitivas/cantidad/cantidad.ts",
    propositos: [
      PROPOSITO(
        "Cantidad de un producto en la hoja de la venta rápida al agregarlo a la cuenta: el entero o el decimal del producto (por unidad, por fracciones o por peso). La pantalla solo arma el texto; el servidor valida que sea mayor que cero, de hasta 4 decimales, de hasta 9999 y múltiplo exacto del paso.",
      ),
      PROPOSITO(
        "Cantidad de una línea ya agregada a la cuenta de la venta rápida: se corrige escribiéndola (sin botones − ni +).",
      ),
      {
        para: "Cantidad que se anula de un ítem ya enviado a cocina desde la ficha de la mesa del salón: la enviada por defecto; menos es una anulación parcial. El servidor valida que no supere lo que hay y que sea múltiplo del paso.",
        fuente: FUENTE_DE_ANULAR_UN_ITEM,
      },
    ],
    consumidores: [CONTROL_DE_CANTIDAD, ANULAR_UN_ITEM_ENVIADO],
    ponerPor: ["cuentas.agregar_linea", "cuentas.anular_linea"],
    requiere: REQUIERE_VENTAS,
  },
  "eleccion-de-opcion-de-venta": {
    // Sin primitiva: es la elección de uno o varios ids dentro de los grupos que el servidor ofrece (lista cerrada del servidor, como `medio-de-cobro` en el inventario). La ficha es el caso que arma
    // el menú de lo que se ofrece; la pantalla solo manda los ids elegidos y el servidor vuelve a validar que correspondan al producto.
    ficha: "src/modulos/catalogo/casos-de-uso/productos-para-vender.ts",
    propositos: [
      PROPOSITO(
        "Medida y opciones de un producto en la hoja de la venta rápida: una medida (si el producto la tiene) y, por grupo, una opción o varias, de las que el servidor ofrece para la sucursal; en la hoja de una promoción, además el plato de cada lugar a elegir.",
      ),
    ],
    consumidores: [HOJA, HOJA_DE_PROMOCION, PRUEBA_DEL_GRUPO],
    ponerPor: ["cuentas.agregar_linea"],
    requiere: REQUIERE_VENTAS,
  },
  "caja-del-cobro": {
    // Sin primitiva: es el id de una de las cajas abiertas que ofrece el servidor (lista cerrada); el caso de uso vuelve a exigir que sea de la sucursal y esté abierta.
    ficha: "src/composicion/decidir-la-caja.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Con dos o más cajas abiertas, en cuál entra lo que se cobra (dueño, 29/12/2026, DEC-CAJ-175). Con una sola no se pregunta.",
      ),
    ],
    consumidores: ["apps/web/ui/plantillas/cobrar/PantallaDeCobroConCaja.cliente.tsx"],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "importe-de-cobro": {
    ficha: "src/primitivas/dinero/importe.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Importe de cada medio de pago de una venta en la hoja de cobro, en pesos y con coma. La pantalla solo lo escribe; el servidor exige que los importes sumen el total al centavo.",
      ),
    ],
    consumidores: [FILA_DE_COBRO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "porcentaje-de-la-parte": {
    ficha: "src/primitivas/cantidad/porcentaje.ts",
    propositos: [
      {
        para: "Porcentaje de cada parte, de la 2 en adelante, al dividir por porcentaje la cuenta de una mesa en el cobro: de 0 a 100 con hasta 2 decimales; la parte 1 es el resto hasta 100 %. La pantalla solo propone los importes de cada cobro; el servidor exige que sumen el total al centavo.",
        fuente: FUENTE_DE_DIVIDIR_POR_PORCENTAJE,
      },
    ],
    consumidores: [DIVIDIR_EN_EL_COBRO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "cupon-del-cobro": {
    ficha: "src/primitivas/texto/cupon-de-pago.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Cupón u operación, opcional, que se anota al cobrar con tarjeta de débito o de crédito. Nunca el número de la tarjeta.",
      ),
    ],
    consumidores: [DATOS_DEL_MEDIO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "ultimos-cuatro-del-cobro": {
    ficha: "src/primitivas/texto/ultimos-cuatro-digitos.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Últimos 4 dígitos de la tarjeta, opcionales, para reconocer el pago de débito o de crédito.",
      ),
    ],
    consumidores: [DATOS_DEL_MEDIO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "marca-de-tarjeta-del-cobro": {
    ficha: "src/modulos/caja/cobrar/opciones-de-cobro.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Marca de la tarjeta, opcional, elegida de las marcas activas que el servidor ofrece (la lista la administra la plataforma).",
      ),
    ],
    consumidores: [DATOS_DEL_MEDIO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "cuotas-del-cobro": {
    ficha: "src/primitivas/cantidad/cuotas.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Cantidad de cuotas, opcional, de un cobro con tarjeta de crédito. Solo se anota: no calcula intereses ni cambia el importe.",
      ),
    ],
    consumidores: [DATOS_DEL_MEDIO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "dni-del-cobro": {
    // No sirve `documento-de-identidad`: es el del receptor de la factura (propósito y consumidor de facturación). Este es un dato del cobro por transferencia.
    ficha: "src/primitivas/identificacion-fiscal/documento.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "DNI, opcional, de quien paga con transferencia. Dato personal: va solo al cobro, nunca a la auditoría ni a un registro.",
      ),
    ],
    consumidores: [DATOS_DEL_MEDIO],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_VENTAS,
  },
  "motivo-de-anulacion": {
    // SUPUESTO (DEC-0342, mismo criterio que `nombre-de-medio-de-pago`): la ficha es el dominio de ventas, que ya tiene el largo y la regla del motivo; no se movió a `primitivas/`.
    ficha: "src/modulos/ventas/dominio/motivo.ts",
    propositos: [
      PROPOSITO_DEL_COBRO(
        "Motivo con el que se anula un ticket entero (decisión 172), desde el resultado de cobrar o desde la ficha del ticket en «Tickets del día».",
      ),
      {
        para: "Motivo, obligatorio, con el que se anula un ítem ya enviado a cocina desde la ficha de la mesa del salón; queda en el aviso a la cocina y en la auditoría.",
        fuente: FUENTE_DE_ANULAR_UN_ITEM,
      },
      {
        para: "Motivo, obligatorio, con el que se cierra una cuenta de mesa sin cobrar nada; queda en el registro del cierre, en los avisos a la cocina y en la auditoría (DEC-SAL-021).",
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-69 (dueño 24/12/2026, hoja 8, punto 6 «6 A»; DEC-SAL-021)",
      },
    ],
    consumidores: [ANULAR_EL_TICKET, ANULAR_UN_ITEM_ENVIADO, QUITAR_CON_MOTIVO, CERRAR_SIN_CONSUMO],
    ponerPor: ["tickets.corregir", "cuentas.anular_linea", "salon.cerrar_sin_consumo"],
    requiere: REQUIERE_VENTAS,
  },
  // Plan B (dueño, 25/12/2026; DEC-VEN-151): lista cerrada de dos opciones; el servidor la vuelve a validar (`anulacion-registrada.ts`) y la base también (0260).
  "destino-de-lo-anulado": {
    ficha: "src/modulos/comandas/casos-de-uso/anulacion-registrada.ts",
    propositos: [
      {
        para: "Qué pasó con el producto que se anula después de enviado: volvió al stock o no se preparó, o se perdió o se consumió (solo lo segundo se descuenta).",
        fuente:
          "arquitectura/propuestas/plan-b-anulaciones/plan.md (dueño 25/12/2026, plan B, textos aprobados; DEC-VEN-151)",
      },
    ],
    consumidores: [ANULAR_UN_ITEM_ENVIADO, CERRAR_SIN_CONSUMO],
    ponerPor: ["cuentas.anular_linea", "salon.cerrar_sin_consumo"],
    requiere: REQUIERE_VENTAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
