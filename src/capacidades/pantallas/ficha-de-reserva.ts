import {
  CONSUMOS,
  FICHA_DESACTIVADA,
  SIN_DOCUMENTO,
  VER_CUENTA,
} from "./fuentes-de-la-ficha-de-reserva";
import { BOTON_DE_DESHACER, TEXTOS_DE_LA_FICHA_DE_DESHACER } from "./partes-de-deshacer";
import { ARCHIVOS_DEL_FOLIO, TEXTOS_DE_LA_FICHA_DEL_FOLIO } from "./partes-de-folio";
import { TEXTOS_DE_LA_FICHA_DEL_SALDO_AL_SALIR } from "./partes-de-saldo-al-salir";
import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «RESERVA» (Reservas; maqueta v1, 13/12/2026; DEC-RES-046; DDD:174: toda pantalla nueva nace con ficha). Mismo formato que las de `ficha-de-reservas.ts`, `ficha-de-calendario.ts` y
 * `ficha-de-cargar-reserva.ts`. La comprueba `test/web/ficha-de-reservas.test.ts` contra el catálogo de textos y el de módulos. No crea acciones ni permisos: cada botón es el caso de uso que ya
 * existe (`registrarEntrada`, `registrarSalida`, `marcarNoShow` y `cancelarEstadia`) y se ofrece solo con el permiso de ESA acción (`estadias.registrar_entrada`, `estadias.registrar_salida`,
 * `estadias.marcar_no_show`, `estadias.cancelar`); la pantalla se lee con `estadias.ver`. NO tiene fila de menú: se llega desde el enlace «Ver reserva» de la ventana del Calendario (la alcanzabilidad
 * la cubre ese enlace). Muestra el precio por noche y el total a quien ve la ficha (DEC-RES-082). Recortes: sin seña, cobro ni penalidad, sin editar ni reprogramar, sin cancelar toda la reserva junta. DEC-RES-048 suma, dentro de esta misma pantalla, el aviso «Este huésped ya se alojó antes» (el de «Cargar reserva», que se calcula en el servidor con los datos
 * del titular y sin contar las otras habitaciones de la misma reserva) y su acción «Crear cliente a partir de este huésped»: lleva a Clientes (`/clientes/nuevo`) con el formulario precargado y `volver`, y se
 * ofrece solo si alguna habitación no tiene cliente y la persona puede editar la estadía (`estadias.editar`, el permiso de Reservas que exige el vínculo) Y crear clientes (`partes.crear`, de Clientes: la
 * ficha solo declara una acción de permiso por botón); el servidor decide igual al ejecutar. Al guardar, Clientes vuelve a la página `/reservas/vincular-cliente` (dos ids, sin otro dato del navegador), que
 * vincula todas las habitaciones sin cliente y lleva a la ficha; si el servidor rechaza, muestra el mensaje general de siempre y «Volver». LÍMITE aceptado (DEC-RES-048): quien conozca ambos identificadores
 * y consiga que un operador con permiso abra ese enlace vincula esa reserva a ese cliente de la misma empresa, una sola vez y con constancia. Los datos del titular viajan en la dirección (aceptado por el
 * dueño). DEC-RES-049 suma, en cada habitación abierta, «Editar» (los datos del huésped de ESA habitación; `estadias.editar`), «Reprogramar» (las fechas, en la misma habitación; `estadias.reprogramar`),
 * «Cambiar producto» (armado y cama; `estadias.editar`) y «Vincular cliente» (uno ya cargado; `estadias.editar`, y la lista de Clientes con `partes.ver`), cada uno en su ventana y UN caso de uso; vincular
 * pide confirmar porque no se deshace. Una versión vieja sale con «Los datos cambiaron mientras los mirabas…»; lo demás, con el mensaje general. En cada noche de una habitación abierta, «Editar» (un importe por concepto) y «Quitar», con motivo (`estadias.ajustar_precio`), y «Copiar» a las noches sin precio (`estadias.pactar_precio`), y «Dar una noche de cortesía» con motivo (`estadias.dar_cortesia`; DEC-RES-090).
 * Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 */

const DE_LOS_MENSAJES_CON_SALIDA = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ningún mensaje deja sin salida (DEC-RES-171)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-171.json del repositorio de código",
} as const;
const MAQUETA_V1 = {
  decidio:
    "el dueño, 13/12/2026: la maqueta «Reserva» v1 de Reservas y sus textos, sin dinero, sin editar ni reprogramar y con la cancelación por habitación (DEC-RES-046)",
  donde:
    "Pedernal-docs: maqueta «Reserva v1» (13/12/2026, artifact BsLjgELmycG9VnkWYrcLXc) y arquitectura/decisiones/registro/DEC-RES-046.json del repositorio de código",
} as const;
const USO_DEL_MODELO = "modelo de la reserva (modelo-de-la-reserva.ts)";
const USO_DE_LA_PANTALLA = "pantalla de la reserva (PantallaDeLaReserva.tsx)";
const USO_DE_LAS_ACCIONES = "acciones de la habitación (AccionesDeLaHabitacion.cliente.tsx)";
const USO_DE_LA_VENTANA = "ventana de cancelar (VentanaDeCancelarEstadia.cliente.tsx)";
const USO_DEL_CALENDARIO = "ventana de una reserva del Calendario (modelo-del-calendario.ts)";
const USO_DEL_AVISO =
  "aviso del huésped que ya se alojó (modelo-de-la-reserva.ts, PantallaDeLaReserva.tsx)";
const USO_DE_LA_VUELTA = "página de vuelta de Clientes (VincularClienteYVolver.cliente.tsx)";
const CREAR_CLIENTE = {
  decidio:
    "el dueño, 13/12/2026: crear un cliente a partir del huésped desde el aviso de la ficha de la reserva, con el texto «Crear cliente a partir de este huésped» (DEC-RES-048)",
  donde:
    "Pedernal-docs: pedido del dueño transmitido por la orquestadora el 13/12/2026 (fila 173 del DDD) y arquitectura/decisiones/registro/DEC-RES-048.json del repositorio de código",
} as const;
const PRECIO = {
  decidio:
    "el dueño aprobó mostrar el precio en la ficha (DEC-RES-082, 23/12); los textos, que ya había aprobado en otras pantallas, se reusan",
  donde:
    "Pedernal-docs: textos ya aprobados de Emisión, Venta y Productos; arquitectura/decisiones/registro/DEC-RES-082.json del repositorio de código",
} as const;
const USO_DEL_PRECIO = "precio de la habitación (modelo-del-precio.ts)";
const DEL_PRECIO = {
  decidio:
    "el dueño, 22/12/2026: ajustar, quitar y copiar el precio con su permiso y con motivo (DEC-RES-058 y 068); los textos ya los había aprobado en otras pantallas",
  donde:
    "Pedernal-docs: textos ya aprobados de Productos y Venta; arquitectura/decisiones/registro/DEC-RES-068.json del repositorio de código",
} as const;
const USO_DE_PONER = "«Poner precio» (modelo-del-precio.ts, VentanaDePonerPrecio.cliente.tsx)";
const DE_LA_HOJA_9 = {
  decidio: "El dueño respondió la hoja 9 el 24/12/2026 (DEC-RES-099, acta A-70)",
  donde:
    "Pedernal-docs: hoja 9; arquitectura/decisiones/registro/DEC-RES-099.json del repositorio de código",
} as const;
const deLaHoja9 = (uso: string) => ({ usos: [USO_DE_PONER, uso], fuente: DE_LA_HOJA_9 }) as const;
const USO_DE_LA_NOCHE = "acciones de una noche (VentanasDelPrecio.cliente.tsx)";
const MODIFICAR = {
  decidio:
    "el dueño, 13/12/2026 («Aprobadas las dos maquetas»; los ajustes de confirmar y de versión vieja, por delegación, fila 173 del DDD): modificar una habitación desde la ficha, con la misma habitación al reprogramar, un cliente existente, confirmar el vínculo y el aviso de versión vieja (DEC-RES-049)",
  donde:
    "Pedernal-docs: maqueta «Modificar una habitación» (13/12/2026, artifact RikdBum13PRv2GZw6bks5x) y arquitectura/decisiones/registro/DEC-RES-049.json del repositorio de código",
} as const;
const USO_DE_MODIFICAR =
  "ventanas de modificar una habitación (VentanasDeModificarLaHabitacion.cliente.tsx)";
const DEL_PASAPORTE = {
  decidio:
    "el dueño, 29/12/2026: el aviso de pasaporte va ahora (DEC-RES-142); el texto es SUPUESTO (DEC-RES-166)",
  donde: "Pedernal-docs; arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-112 punto 9",
};
const delPasaporte = (caso: string) => ({
  usos: [USO_DEL_MODELO, `huésped con pasaporte: ${caso}`],
  fuente: DEL_PASAPORTE,
});
const DEL_CONSEJO = {
  decidio:
    "el dueño, 02/01/2027: avisar por capacidad y recomendar el tipo; textos SUPUESTO (DEC-RES-224)",
  donde:
    "Pedernal-docs: pedido del dueño del 02/01/2027 (acta por asentar) y arquitectura/decisiones/registro/DEC-RES-224.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: MAQUETA_V1 }) as const;
const alModificar = (...usos: string[]) => ({ usos, fuente: MODIFICAR }) as const;

export const FICHA_DE_RESERVA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/reserva/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeLaReserva.tsx",
    "apps/web/ui/plantillas/reservas/AccionesDeLaHabitacion.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VentanaDeCancelarEstadia.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-la-reserva.ts",
    "apps/web/ui/plantillas/reservas/modelo-del-precio.ts",
    "apps/web/ui/plantillas/reservas/PrecioDeLaHabitacion.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDelPrecio.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VentanaDePonerPrecio.cliente.tsx",
    "apps/web/ui/plantillas/reservas/vista-de-la-reserva.ts",
    "apps/web/ui/plantillas/reservas/rutas-de-reservas.ts",
    "apps/web/app/s/app/(operacion)/reservas/vincular-cliente/page.tsx",
    "apps/web/ui/plantillas/reservas/VincularClienteYVolver.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeModificarLaHabitacion.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VentanaDeReservas.cliente.tsx",
    ...ARCHIVOS_DEL_FOLIO,
  ],
  rutas: ["/reservas/reserva", "/reservas/vincular-cliente"],
  titulo: "reservas.reserva.titulo",
  acceso: "estadias.ver",
  botones: [
    {
      id: "poner-precio",
      texto: "reservas.reserva.poner_precio",
      hace: { envia: "estadias.pactar_precio" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar-precio",
      texto: "catalogo.accion.editar",
      hace: { envia: "estadias.ajustar_precio" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar-precio",
      texto: "catalogo.accion.quitar",
      hace: { envia: "estadias.ajustar_precio" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "dar-cortesia",
      texto: "roles.accion.estadias.dar_cortesia",
      hace: { envia: "estadias.dar_cortesia" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "copiar-precio",
      texto: "catalogo.accion.copiar",
      hace: { envia: "estadias.pactar_precio" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "registrar-entrada",
      texto: "reservas.reserva.registrar_entrada",
      hace: { envia: "estadias.registrar_entrada" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "no-se-presento",
      texto: "reservas.reserva.no_se_presento",
      hace: { envia: "estadias.marcar_no_show" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "reservas.reserva.cancelar_habitacion",
      hace: { envia: "estadias.cancelar" },
      sinPermiso: "AUSENTE",
    },
    BOTON_DE_DESHACER,
    {
      id: "registrar-salida",
      texto: "reservas.reserva.registrar_salida",
      hace: { envia: "estadias.registrar_salida" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "catalogo.accion.editar",
      hace: { envia: "estadias.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reprogramar",
      texto: "reservas.reserva.reprogramar",
      hace: { envia: "estadias.reprogramar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cambiar-producto",
      texto: "reservas.reserva.cambiar_producto",
      hace: { envia: "estadias.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "vincular-cliente",
      texto: "reservas.reserva.vincular_cliente",
      hace: { envia: "estadias.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "crear-cliente",
      texto: "reservas.reserva.crear_cliente",
      hace: { envia: "estadias.editar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.reserva.titulo": de("título de la pantalla (con el número de la reserva)"),
    "reservas.reserva.ver_reserva": de(USO_DEL_CALENDARIO),
    "reservas.reserva.sena_pendiente": {
      usos: ["aviso junto a «Ver cuenta» en una cancelada (enlace-a-la-cuenta.ts)"],
      fuente: {
        decidio: "el dueño, 29/12/2026: textos al cancelar una reserva con seña (DEC-RES-134)",
        donde:
          "Pedernal-docs; arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-103 punto 7",
      },
    },
    "reservas.reserva.pasaporte_sin_ficha": delPasaporte("una habitación sin cliente"),
    "reservas.reserva.pasaporte_sin_permiso_de_crear": delPasaporte(
      "sin permiso de crear clientes",
    ),
    "reservas.reserva.pasaporte_sin_permiso_de_editar": delPasaporte(
      "sin permiso de editar estadías",
    ),
    "reservas.reserva.ficha_desactivada": {
      usos: [USO_DEL_MODELO, "el documento es de una ficha desactivada"],
      fuente: FICHA_DESACTIVADA,
    },
    "reservas.reserva.registrar_entrada": de(
      USO_DE_LAS_ACCIONES,
      "botón de la habitación confirmada",
    ),
    "reservas.reserva.registrar_salida": de(
      USO_DE_LAS_ACCIONES,
      "botón de la habitación en la casa",
    ),
    "reservas.reserva.no_se_presento": de(
      USO_DE_LAS_ACCIONES,
      "botón de la habitación confirmada",
      "estado de una habitación",
    ),
    "reservas.reserva.cancelada": de(USO_DEL_MODELO, "estado de una habitación"),
    "reservas.consumos.permite": {
      usos: [USO_DEL_MODELO, USO_DE_LAS_ACCIONES],
      fuente: CONSUMOS,
    },
    "reservas.consumos.falta_documento": {
      usos: [USO_DEL_MODELO],
      fuente: CONSUMOS,
    },
    "reservas.reserva.registrar_cobro": {
      usos: ["botón de la habitación con saldo (enlace-a-la-cuenta.ts)"],
      fuente: {
        decidio: "el dueño, 29/12/2026, sobre los textos de la seña (acta A-94, punto 10)",
        donde:
          "Pedernal-docs: textos del 28/12; arquitectura/decisiones/registro/DEC-RES-129.json del repositorio de código",
      },
    },
    "ventas.venta.ver_cuenta": {
      usos: ["enlace a la cuenta de la estadía (enlace-a-la-cuenta.ts)"],
      fuente: VER_CUENTA,
    },
    "reservas.cuenta.falta_documento": {
      usos: ["aviso junto a «Ver cuenta» (enlace-a-la-cuenta.ts)"],
      fuente: SIN_DOCUMENTO,
    },
    "reservas.reserva.crear_cliente": {
      usos: [USO_DEL_AVISO, "acción del aviso: lleva a Clientes con el formulario precargado"],
      fuente: CREAR_CLIENTE,
    },
    "reservas.cargar_reserva.huesped_ya_se_alojo": de(
      USO_DEL_AVISO,
      "aviso calculado en el servidor con el titular, sin contar las habitaciones de la misma reserva",
    ),
    "reservas.reserva.reprogramar": alModificar(USO_DE_MODIFICAR, "botón y título de la ventana"),
    "reservas.reserva.cambiar_producto": alModificar(
      USO_DE_MODIFICAR,
      "botón y título de la ventana",
    ),
    "reservas.reserva.vincular_cliente": alModificar(
      USO_DE_MODIFICAR,
      "botón y título de la ventana",
      "botón que confirma el vínculo",
    ),
    "reservas.reserva.vincular_pregunta": alModificar(
      USO_DE_MODIFICAR,
      "confirmación antes de vincular (no se deshace)",
    ),
    "catalogo.accion.editar": alModificar(USO_DE_MODIFICAR, "botón y título de la ventana"),
    "catalogo.accion.guardar": alModificar(USO_DE_MODIFICAR, "botón que envía cada ventana"),
    "clientes.formulario.tipo_de_documento": alModificar(USO_DE_MODIFICAR, "campo de «Editar»"),
    "ventas_cargadas.carga.numero_de_documento": alModificar(USO_DE_MODIFICAR, "campo de «Editar»"),
    "catalogo.opciones.producto": alModificar(USO_DE_MODIFICAR, "campo de «Cambiar producto»"),
    "reservas.camas.ventana.titulo": alModificar(USO_DE_MODIFICAR, "campo de «Cambiar producto»"),
    "reservas.bloqueos.habitacion": alModificar(
      USO_DEL_MODELO,
      "etiqueta de cada producto (la de «Cargar reserva»)",
    ),
    "fiscal.pantalla.listado_sin_documento": alModificar(
      USO_DE_MODIFICAR,
      "opción «Sin elegir» de los selectores",
    ),
    "fiscal.pantalla.rotulo_cliente": alModificar(
      USO_DE_MODIFICAR,
      "campo de «Vincular cliente»",
      "línea «Cliente: …» de la habitación",
    ),
    "error.fiscal_version_desactualizada": alModificar(
      USO_DE_MODIFICAR,
      "una versión vieja al guardar (otra persona la cambió antes)",
    ),
    "reservas.error.habitacion_ocupada": alModificar(
      USO_DE_MODIFICAR,
      "reprogramar a noches ya ocupadas o bloqueadas",
    ),
    // Los de otras pantallas que la maqueta repite y se reusan de su clave.
    "reservas.cargar_reserva.huesped": de(USO_DEL_MODELO, "título del grupo del huésped"),
    "reservas.cargar_reserva.adultos": de(USO_DEL_MODELO, "línea de la habitación"),
    "reservas.cargar_reserva.menores": de(USO_DEL_MODELO, "línea de la habitación"),
    "reservas.habitaciones.titulo": de(USO_DEL_MODELO, USO_DE_LA_PANTALLA),
    "reservas.calendario.habitacion": de(USO_DEL_MODELO, "título de cada tarjeta"),
    "reservas.calendario.estado_a_llegar": de(USO_DEL_MODELO, "estado de una habitación"),
    "reservas.calendario.en_la_casa": de(USO_DEL_MODELO, "estado de una habitación"),
    "reservas.calendario.finalizada": de(USO_DEL_MODELO, "estado de una habitación"),
    "reservas.calendario.noche": de(USO_DEL_MODELO, "línea de la habitación"),
    "reservas.calendario.noches": de(USO_DEL_MODELO, "línea de la habitación"),
    "reservas.cuenta.saldo_sin_noches": de(USO_DEL_MODELO, "aviso junto a «Registrar salida»"),
    "fiscal.pantalla.config_cert_titular": de(USO_DEL_MODELO, "dato del huésped"),
    "fiscal.pantalla.listado_rotulo_documento": de(USO_DEL_MODELO, "dato del huésped"),
    "fiscal.pantalla.documento_dni": de(USO_DEL_MODELO, "tipo del documento del titular"),
    "fiscal.pantalla.documento_cuit": de(USO_DEL_MODELO, "tipo del documento del titular"),
    "fiscal.pantalla.documento_cuil": de(USO_DEL_MODELO, "tipo del documento del titular"),
    "fiscal.pantalla.documento_cdi": de(USO_DEL_MODELO, "tipo del documento del titular"),
    "fiscal.pantalla.documento_pasaporte": de(USO_DEL_MODELO, "tipo del documento del titular"),
    "sucursal.telefono": de(USO_DEL_MODELO, "dato del huésped"),
    "clientes.formulario.email": de(USO_DEL_MODELO, "dato del huésped"),
    "clientes.formulario.nota": de(USO_DEL_MODELO, "dato del huésped"),
    "reservas.reserva.poner_precio": deLaHoja9("botón y título de la ventana"),
    "reservas.reserva.precio_a_mano": deLaHoja9("opción del selector"),
    "reservas.reserva.total_parcial": deLaHoja9("total con noches sin precio"),
    "reservas.reserva.tambien_a_mano": deLaHoja9("nota de la ventana"),
    "reservas.reserva.total_sin_precio": deLaHoja9("campo del total a mano"),
    "reservas.consejo.admite": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.salida_al_editar": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.precio_no_cambia": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.precio_no_cambia_sin_permiso": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.sin_precio_para_adultos": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.adulto": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.adultos": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.menor": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.menores": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.plaza": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.capacidad.resumen.plazas": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.salida_al_cargar": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.varias": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.no_alcanzan": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.recomendado": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.otros": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.consejo.elegir": {
      usos: ["aviso al editar personas y al poner precio"],
      fuente: DEL_CONSEJO,
    },
    "reservas.reserva.cero_es_cortesia": deLaHoja9("total en $ 0"),
    "reservas.reserva.sin_tarifa": {
      usos: ["sin tarifa que sirva, a quien puede crearla"],
      fuente: DE_LOS_MENSAJES_CON_SALIDA,
    },
    "reservas.reserva.falta_tarifa": deLaHoja9("motivo, sin tarifa que sirva"),
    "reservas.tarifas.titulo": { usos: [USO_DE_PONER, "rótulo del selector"], fuente: PRECIO },
    "roles.accion.estadias.ajustar_precio": deLaHoja9("nombre del permiso en la nota"),
    "roles.accion.tarifas.crear": deLaHoja9("nombre del permiso en el motivo"),
    "ventas.ticket.estado.cortesia": {
      usos: [USO_DEL_PRECIO, "noche en $ 0"],
      fuente: {
        decidio:
          "el dueño ya aprobó el texto «Cortesía» en Ventas; mostrarlo en la noche en $ 0 de la ficha es un SUPUESTO (DEC-RES-100) que el dueño todavía no confirmó",
        donde: "Pedernal-docs: textos ya aprobados de Venta",
      },
    },
    "fiscal.pantalla.emitir_precio": { usos: [USO_DEL_PRECIO, "título"], fuente: PRECIO },
    "ventas.venta.total": { usos: [USO_DEL_PRECIO, "total de la habitación"], fuente: PRECIO },
    "catalogo.precio.sin_precio": { usos: [USO_DEL_PRECIO, "noche sin precio"], fuente: PRECIO },
    "catalogo.accion.quitar": { usos: [USO_DE_LA_NOCHE, "botón y título"], fuente: DEL_PRECIO },
    "catalogo.accion.copiar": { usos: [USO_DE_LA_NOCHE, "botón"], fuente: DEL_PRECIO },
    "roles.accion.estadias.dar_cortesia": {
      usos: [USO_DE_LA_NOCHE, "botón y título"],
      fuente: DEL_PRECIO,
    },
    "ventas.cobro.importe": { usos: [USO_DE_LA_NOCHE, "campo por concepto"], fuente: DEL_PRECIO },
    "catalogo.carta.no_disponible": {
      usos: [USO_DE_LA_NOCHE, "concepto sin nombre visible"],
      fuente: DEL_PRECIO,
    },
    "stock.accion.entrada": de(USO_DEL_MODELO, "línea de la habitación"),
    "stock.accion.salida": de(USO_DEL_MODELO, "línea de la habitación"),
    "stock.accion.motivo": de(
      USO_DEL_MODELO,
      "línea de una habitación cancelada",
      USO_DE_LA_VENTANA,
    ),
    "catalogo.accion.cancelar": de(USO_DEL_MODELO, "título de la ventana de cancelar"),
    ...TEXTOS_DE_LA_FICHA_DE_DESHACER,
    ...TEXTOS_DE_LA_FICHA_DEL_SALDO_AL_SALIR,
    ...TEXTOS_DE_LA_FICHA_DEL_FOLIO,
    "reservas.reserva.cancelar_habitacion": {
      usos: [USO_DEL_MODELO, "botón de la habitación confirmada", "botón que confirma la ventana"],
      fuente: {
        decidio: "el dueño, 23/12/2026: «SI , ES MÁS CLARO» (DEC-RES-083)",
        donde:
          "Pedernal-docs: respuesta del dueño del 23/12/2026 transmitida por el orquestador (por asentar en 11-especificaciones/decisiones-del-dueno-2026-12.md) y arquitectura/decisiones/registro/DEC-RES-083.json del repositorio de código",
      },
    },
    "ventas.ticket.volver": de(
      USO_DE_LA_VENTANA,
      "botón que cierra la ventana sin cancelar",
      USO_DE_LA_VUELTA,
    ),
    "salon.texto.escritorio_cerrar": de(USO_DE_LA_VENTANA, "botón de cerrar de la ventana"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
