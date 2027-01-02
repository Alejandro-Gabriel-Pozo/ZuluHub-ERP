import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «CARGAR RESERVA» (Reservas; maqueta v1 del dueño, 12/12/2026; DEC-RES-043; DDD:174: toda pantalla nueva nace con ficha). Mismo formato que las de `ficha-de-reservas.ts` y `ficha-de-calendario.ts`.
 * La comprueba `test/web/ficha-de-reservas.test.ts` contra el catálogo de textos, el de módulos y la tabla del menú. No crea acciones ni permisos: «Guardar» es el caso de uso `crearReserva`, que exige
 * `estadias.crear` (DEC-RES-039: sin permiso nuevo). Recortes de la maqueta: sin tarifa sugerida, sin seña ni cobro (son de ventas), y el documento es solo del titular (DEC-RES-042). Previene: un botón o
 * un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */

const MAQUETA_V1 = {
  decidio:
    "el dueño, 12/12/2026: la maqueta «Cargar reserva» v1 de Reservas y sus textos, sin tarifa, seña ni cobro (DEC-RES-043)",
  donde:
    "Pedernal-docs: maqueta «Cargar reserva v1» (12/12/2026, artifact Wi4Dsgjag47refHGmcjtHg) y arquitectura/decisiones/registro/DEC-RES-043.json del repositorio de código",
} as const;
const AVISO_DE_HUESPED = {
  decidio:
    "el dueño, 12/12/2026: avisar «Este huésped ya se alojó antes» en Cargar reserva (pedido suyo, DEC-RES-045, por confirmar)",
  donde:
    "Pedernal-docs: pedido del dueño del 12/12/2026 (fila 173 del DDD) y arquitectura/decisiones/registro/DEC-RES-045.json del repositorio de código",
} as const;
const DE_LOS_MENSAJES_CON_SALIDA = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ningún mensaje deja sin salida (DEC-RES-171)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-171.json del repositorio de código",
} as const;
const AVISO_DE_LO_QUE_FALTA = {
  decidio:
    "el dueño, 22/12/2026, «6. A»: decir qué falta en lugar de dejar la pantalla en blanco (DEC-RES-074)",
  donde:
    "Pedernal-docs: hoja 3 de preguntas del 22/12/2026 y arquitectura/decisiones/registro/DEC-RES-074.json del repositorio de código",
} as const;
const DEL_CONSEJO = {
  decidio:
    "el dueño, 02/01/2027: avisar por capacidad y recomendar el tipo; textos SUPUESTO (DEC-RES-224)",
  donde:
    "Pedernal-docs: pedido del dueño del 02/01/2027 (acta por asentar) y arquitectura/decisiones/registro/DEC-RES-224.json del repositorio de código",
} as const;
const USO_DEL_MODELO = "modelo del formulario (modelo-de-cargar-reserva.ts)";
const USO_DE_LA_TARJETA = "tarjeta de una habitación (TarjetaDeHabitacion.cliente.tsx)";
const USO_DEL_FORMULARIO = "formulario (FormularioDeCargarReserva.cliente.tsx)";
const USO_DEL_MENU = "fila del menú";
const de = (...usos: string[]) => ({ usos, fuente: MAQUETA_V1 }) as const;

export const FICHA_DE_CARGAR_RESERVA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/cargar-reserva/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeCargarReserva.tsx",
    "apps/web/ui/plantillas/reservas/FormularioDeCargarReserva.cliente.tsx",
    "apps/web/ui/plantillas/reservas/TarjetaDeHabitacion.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-cargar-reserva.ts",
    "apps/web/ui/plantillas/reservas/modelo-del-aviso-de-huesped.ts",
    "apps/web/ui/plantillas/reservas/tarjetas-de-cargar-reserva.ts",
    "apps/web/ui/plantillas/reservas/ConsejoDeLaTarjeta.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-del-consejo.ts",
    "apps/web/ui/plantillas/reservas/useConsejoDelGrupo.ts",
    "apps/web/ui/plantillas/reservas/rutas-de-reservas.ts",
  ],
  rutas: ["/reservas/cargar-reserva"],
  titulo: "reservas.cargar_reserva.titulo",
  acceso: "estadias.crear",
  botones: [
    {
      id: "agregar-habitacion",
      texto: "reservas.habitaciones.agregar",
      hace: { envia: "estadias.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar",
      texto: "catalogo.accion.quitar",
      hace: { envia: "estadias.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "estadias.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.cargar_reserva.titulo": de("título de la pantalla", USO_DEL_MENU),
    "reservas.cargar_reserva.huesped": de(USO_DEL_MODELO, "título del grupo del huésped"),
    "reservas.cargar_reserva.habitacion_n": de(USO_DE_LA_TARJETA, "título de cada tarjeta"),
    "reservas.cargar_reserva.adultos": de(USO_DE_LA_TARJETA, "campo de la tarjeta"),
    "reservas.cargar_reserva.menores": de(USO_DE_LA_TARJETA, "campo de la tarjeta"),
    "reservas.cargar_reserva.ocupantes": de(USO_DE_LA_TARJETA, "aviso bajo la tarjeta"),
    "reservas.cargar_reserva.huesped_ya_se_alojo": {
      usos: [USO_DEL_MODELO, "aviso del grupo del huésped (no bloquea «Guardar»)"],
      fuente: AVISO_DE_HUESPED,
    },
    "reservas.cargar_reserva.sin_armado": {
      usos: [USO_DEL_MODELO, "aviso en lugar del formulario"],
      fuente: AVISO_DE_LO_QUE_FALTA,
    },
    "reservas.cargar_reserva.sin_camas": {
      usos: ["aviso de habitaciones con armado sin camas"],
      fuente: DE_LOS_MENSAJES_CON_SALIDA,
    },
    "reservas.cargar_reserva.pedirlo": {
      usos: ["a quién pedirlo, sin el permiso"],
      fuente: DE_LOS_MENSAJES_CON_SALIDA,
    },
    "reservas.armados.titulo": {
      usos: ["enlace del aviso sin camas"],
      fuente: DE_LOS_MENSAJES_CON_SALIDA,
    },
    "roles.accion.armados.editar": {
      usos: ["nombre del permiso"],
      fuente: DE_LOS_MENSAJES_CON_SALIDA,
    },
    "roles.accion.habitaciones.editar": {
      usos: ["nombre del permiso"],
      fuente: DE_LOS_MENSAJES_CON_SALIDA,
    },
    "reservas.consejo.admite": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.adulto": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.adultos": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.menor": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.menores": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.plaza": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.plazas": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.salida_al_cargar": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.salida_al_editar": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.varias": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.no_alcanzan": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.recomendado": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.otros": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.elegir": {
      usos: ["consejo por capacidad bajo la tarjeta"],
      fuente: DEL_CONSEJO,
    },
    // Los de otras pantallas que la maqueta repite y se reusan de su clave.
    "fiscal.pantalla.config_cert_titular": de(USO_DEL_MODELO, "campo del huésped"),
    "sucursal.telefono": de(USO_DEL_MODELO, "campo del huésped"),
    "clientes.formulario.email": de(USO_DEL_MODELO, "campo del huésped"),
    "clientes.formulario.tipo_de_documento": de(USO_DEL_MODELO, "campo del huésped"),
    "ventas_cargadas.carga.numero_de_documento": de(USO_DEL_MODELO, "campo del huésped"),
    "fiscal.pantalla.documento_dni": de(USO_DEL_MODELO, "opción del tipo de documento"),
    "fiscal.pantalla.documento_cuit": de(USO_DEL_MODELO, "opción del tipo de documento"),
    "fiscal.pantalla.documento_pasaporte": de(USO_DEL_MODELO, "opción del tipo de documento"),
    "fiscal.pantalla.listado_sin_documento": de(
      USO_DEL_MODELO,
      "opción vacía del tipo de documento y de la cama",
    ),
    "clientes.formulario.nota": de(USO_DEL_MODELO, "campo de la nota de la reserva"),
    "reservas.habitaciones.titulo": de(USO_DEL_MODELO, "título del grupo de las tarjetas"),
    "reservas.bloqueos.habitacion": de(
      USO_DEL_MODELO,
      "campo de la tarjeta",
      "armado del producto",
    ),
    "stock.accion.entrada": de(USO_DEL_MODELO, "campo de la tarjeta"),
    "stock.accion.salida": de(USO_DEL_MODELO, "campo de la tarjeta"),
    "reservas.calendario.noche": de(USO_DEL_MODELO, "línea viva bajo las fechas"),
    "reservas.calendario.noches": de(USO_DEL_MODELO, "línea viva bajo las fechas"),
    "catalogo.opciones.producto": de(USO_DEL_MODELO, "campo de la tarjeta"),
    "reservas.camas.ventana.titulo": de(USO_DEL_MODELO, "campo de la tarjeta"),
    "reservas.habitaciones.agregar": de(USO_DEL_MODELO, USO_DEL_FORMULARIO),
    "catalogo.accion.quitar": de(USO_DEL_MODELO, USO_DE_LA_TARJETA),
    "catalogo.accion.guardar": de(USO_DEL_MODELO, USO_DEL_FORMULARIO),
    "catalogo.accion.cancelar": de(USO_DEL_MODELO, USO_DEL_FORMULARIO),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
