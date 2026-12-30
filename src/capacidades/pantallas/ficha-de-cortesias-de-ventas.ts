import type { FichaDeAnulaciones } from "./ficha-de-anulaciones";

/**
 * LA FICHA DE «CORTESÍAS» DE VENTAS (DEC-VEN-182 y 192). Una ruta (`/ventas/cortesias`): los filtros (Sucursal, Desde, Hasta y «Aplicar filtros»), «Por persona» (una fila por día y persona) y «Detalle». SOLO LECTURA. Nunca hay
 * «todas» las sucursales. Solo quien tiene `informe_de_cortesias.ver`. La comprueba `test/web/ficha-de-cortesias-de-ventas.test.ts`. Previene: un texto que nadie aprobó y una fila de menú que se mueve sin que la ficha lo note.
 */
const YA_EXISTENTE = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (las claves de cada fila, en src/capacidades/vocabulario/)",
} as const;
const PROPIO = {
  decidio: "pendiente del dueño (DEC-VEN-192): aviso descriptivo que calca el de «Anulaciones»",
  donde: "arquitectura/decisiones/registro/DEC-VEN-192.json",
} as const;
const USO = "apps/web/ui/plantillas/cortesias/textos-de-cortesias.ts";
const reusado = (donde: string) => ({ usos: [USO, donde], fuente: YA_EXISTENTE });

export const FICHA_DE_CORTESIAS_DE_VENTAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas/cortesias/page.tsx",
    "apps/web/servidor/cortesias-de-ventas.ts",
    "apps/web/ui/plantillas/cortesias/FormularioDeCortesiasDeVentas.cliente.tsx",
    "apps/web/ui/plantillas/cortesias/PantallaDeCortesiasDeVentas.tsx",
    "apps/web/ui/plantillas/cortesias/modelo-de-cortesias-de-ventas.ts",
    USO,
    "src/composicion/cortesias-de-ventas-web.ts",
  ],
  rutas: ["/ventas/cortesias"],
  titulo: "cierre.control.cortesias",
  acceso: "informe_de_cortesias.ver",
  botones: [
    {
      id: "aplicar-filtros",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/ventas/cortesias" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: {
    VACIO: "catalogo.lista.sin_resultados",
    ERROR: "ventas.error.accion_no_permitida",
    SIN_SUCURSAL: "sucursal.elegir",
  },
  textos: {
    "cierre.control.cortesias": reusado("título, fila del menú y columna"),
    "sucursal.etiqueta": reusado("rótulo del filtro de sucursal"),
    "sucursal.elegir": reusado("opción vacía del filtro"),
    "fiscal.pantalla.listado_rotulo_desde": reusado("rótulo del filtro «Desde»"),
    "fiscal.pantalla.listado_rotulo_hasta": reusado("rótulo del filtro «Hasta»"),
    "fiscal.pantalla.listado_aplicar": reusado("botón de los filtros"),
    "ventas.anulaciones.por_persona": reusado("título del primer bloque"),
    "stock.accion.detalle": reusado("título del segundo bloque"),
    "catalogo.lista.sin_resultados": reusado("período sin cortesías"),
    "ventas.anulaciones.sin_sucursal": reusado("sin ninguna sucursal asignada"),
    "fiscal.pantalla.rotulo_fecha": reusado("columna «Fecha»"),
    "ventas.anulaciones.fecha_y_hora": reusado("columna del detalle"),
    "clientes.lista.persona": reusado("columna «Persona»"),
    "catalogo.opciones.producto": reusado("columna «Producto»"),
    "ventas.venta.cantidad": reusado("columna «Cantidad»"),
    "ventas.anulaciones.ticket": reusado("columna «Ticket»"),
    "ventas.ticket.numero": reusado("número del ticket"),
    "receta.ficha.sin_dato": reusado("la persona cuando no se puede mostrar"),
    "ventas.anulaciones.periodo_largo": reusado("período de más de 92 días"),
    "ventas.cortesias.demasiadas": {
      usos: [USO, "más de 2000 cortesías en el período"],
      fuente: PROPIO,
    },
    "fiscal.pantalla.listado_error_fechas_invertidas": reusado("fechas al revés"),
    "fiscal.pantalla.listado_error_fecha_desde_no_existe": reusado("fecha «desde» ilegible"),
    "fiscal.pantalla.listado_error_fecha_hasta_no_existe": reusado("fecha «hasta» ilegible"),
    "ventas.error.accion_no_permitida": reusado("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeAnulaciones;
