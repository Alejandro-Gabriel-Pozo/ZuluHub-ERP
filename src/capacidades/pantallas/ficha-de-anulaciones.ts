import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «ANULACIONES» (DDD:174: toda pantalla nueva nace con ficha; DEC-IDE-015). Una ruta (`/ventas/anulaciones`): los filtros (Sucursal, Desde, Hasta y «Aplicar filtros») y los bloques «Por persona» (con su nota),
 * «Por producto» (los dos con sus totales separados por «Producto», «Cuenta» y «Ticket»; ninguno los suma, DEC-IDE-016) y «Detalle». SOLO LECTURA: ningún botón envía nada. Nunca hay «todas» las sucursales. Solo quien tiene `informe_de_anulaciones.ver` (gerente y administrador). La comprueba `test/web/ficha-de-anulaciones.test.ts`
 * contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos. Previene: un texto o un botón que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * Qué NO tiene: ningún texto por motivo de rechazo (período inválido o demasiadas filas salen con el genérico) ni descarga.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeAnulaciones = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"VACIO" | "ERROR" | "SIN_SUCURSAL", ClaveDeTexto>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_INFORME: FuenteDeTexto = {
  decidio: "el dueño (25/12/2026): los textos del informe de anulaciones",
  donde:
    "arquitectura/decisiones/registro/DEC-IDE-015.json (aprobación transmitida por el orquestador; Pedernal-docs no tiene maqueta de esta pantalla)",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (las claves de cada fila, en src/capacidades/vocabulario/)",
};
const DE_LAS_MARCAS: FuenteDeTexto = {
  decidio: "el orquestador, por delegación del dueño (29/12/2026: «los textos aprobalos vos»)",
  donde: "arquitectura/decisiones/registro/DEC-PAN-148.json (acta pendiente de Registro)",
};
const USO = "apps/web/ui/plantillas/anulaciones/textos-de-anulaciones.ts";
const propio = (donde: string): TextoDeFicha => ({ usos: [USO, donde], fuente: DEL_INFORME });
const reusado = (donde: string): TextoDeFicha => ({ usos: [USO, donde], fuente: YA_EXISTENTE });

export const FICHA_DE_ANULACIONES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas/anulaciones/page.tsx",
    "apps/web/servidor/anulaciones.ts",
    "apps/web/ui/plantillas/anulaciones/FormularioDeAnulaciones.cliente.tsx",
    "apps/web/ui/plantillas/anulaciones/PantallaDeAnulaciones.tsx",
    "apps/web/ui/plantillas/anulaciones/modelo-de-anulaciones.ts",
    USO,
    "src/composicion/anulaciones-web.ts",
    "src/composicion/entradas-de-anulaciones.ts",
  ],
  rutas: ["/ventas/anulaciones"],
  titulo: "cierre.control.anulaciones",
  acceso: "informe_de_anulaciones.ver",
  botones: [
    {
      id: "aplicar-filtros",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/ventas/anulaciones" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: {
    VACIO: "ventas.anulaciones.vacio",
    ERROR: "ventas.error.accion_no_permitida",
    SIN_SUCURSAL: "sucursal.elegir",
  },
  textos: {
    "cierre.control.anulaciones": reusado("título de la pantalla y fila del menú"),
    "sucursal.etiqueta": reusado("rótulo del filtro de sucursal"),
    "sucursal.elegir": reusado("opción vacía del filtro cuando no hay sucursal elegida"),
    "fiscal.pantalla.listado_rotulo_desde": reusado("rótulo del filtro «Desde»"),
    "fiscal.pantalla.listado_rotulo_hasta": reusado("rótulo del filtro «Hasta»"),
    "fiscal.pantalla.listado_aplicar": reusado("botón de los filtros"),
    "ventas.anulaciones.por_persona": propio("título del primer bloque"),
    "ventas.anulaciones.nota": propio("texto bajo «Por persona»"),
    "ventas.anulaciones.por_producto": propio("título del segundo bloque"),
    "stock.accion.detalle": reusado("título del tercer bloque"),
    "ventas.anulaciones.fecha_y_hora": propio("columna del detalle"),
    "clientes.lista.persona": reusado("columna «Persona»"),
    "catalogo.opciones.producto": reusado(
      "columna «Producto» y rótulo de los totales de productos",
    ),
    "ventas.venta.cantidad": reusado("columna «Cantidad»"),
    "receta.ficha.sin_dato": reusado(
      "la persona cuando no se puede mostrar su correo, y «Qué pasó con el producto» sin destino registrado",
    ),
    "ventas.anulaciones.sin_sucursal": propio("sin ninguna sucursal asignada"),
    "ventas.anulaciones.periodo_largo": propio("período de más de 92 días"),
    "ventas.anulaciones.demasiadas": propio("más de 2000 anulaciones en el período"),
    "fiscal.pantalla.listado_error_fechas_invertidas": reusado("fechas al revés"),
    "fiscal.pantalla.listado_error_fecha_desde_no_existe": reusado("fecha «desde» ilegible"),
    "fiscal.pantalla.listado_error_fecha_hasta_no_existe": reusado("fecha «hasta» ilegible"),
    "ventas.cobro.importe": reusado("columna «Importe»"),
    "ventas.ticket.motivo": reusado("columna «Motivo»"),
    "ventas.anulaciones.mesa_o_ticket": propio("columna del detalle"),
    "fiscal.pantalla.listado_rotulo_estado": reusado("columna de «Sin enviar» y «Enviado»"),
    "compras.pedidos_de_pago.sin_enviar": reusado("estado de un producto anulado"),
    "presupuestos.estado.enviado": reusado("estado de un producto anulado"),
    "ventas.anulaciones.cuenta": propio(
      "rótulo de los totales de cuentas y columna «Producto» de una cuenta anulada",
    ),
    "ventas.anulaciones.ticket": propio(
      "rótulo de los totales de tickets y columna «Producto» de un ticket anulado",
    ),
    "salon.texto.admin_mesa_numero": reusado("columna «Mesa o ticket»"),
    "ventas.ticket.numero": reusado("columna «Mesa o ticket»"),
    "ventas.anulaciones.que_paso": propio("columna del detalle de productos"),
    "comandas.texto.anulacion_volvio": reusado("qué pasó con el producto"),
    "comandas.texto.anulacion_se_perdio": reusado("qué pasó con el producto"),
    "ventas.anulaciones.cuenta_mostrada": {
      usos: [
        USO,
        "columna «Mesa o ticket»: productos y cuentas anulados después de mostrar la cuenta",
      ],
      fuente: DE_LAS_MARCAS,
    },
    "ventas.anulaciones.a_cuenta_corriente": {
      usos: [USO, "columna «Mesa o ticket»: ticket anulado que estaba en cuenta corriente"],
      fuente: DE_LAS_MARCAS,
    },
    "ventas.anulaciones.vacio": propio("período sin anulaciones"),
    "ventas.error.accion_no_permitida": reusado("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeAnulaciones;
