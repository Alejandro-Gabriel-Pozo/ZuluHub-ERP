import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Los textos de las pantallas de «Consultas» de alojamiento (SUPUESTO, DEC-RES-228; ajustados por Diseño 2). */
const FUENTE: FuenteDeTexto = { decision: "DEC-RES-228" };
const texto = <const T extends string>(porDefecto: T) =>
  ({ porDefecto, largoMaximo: 120, usos: ["DE_FICHA"], fuente: FUENTE }) as const;

export const TEXTOS_DE_CONSULTAS = {
  "reservas.consultas.titulo": texto("Consultas"),
  "reservas.consultas.cargar": texto("Cargar consulta"),
  "reservas.consultas.abiertas": texto("Abiertas"),
  "reservas.consultas.descartadas": texto("Descartadas"),
  "reservas.consultas.vacio_abiertas": texto("No hay consultas abiertas"),
  "reservas.consultas.vacio_descartadas": texto("No hay consultas descartadas"),
  "reservas.consultas.hay_mas": texto("Hay más consultas: se muestran las 200 más nuevas"),
  "reservas.consultas.estado_nueva": texto("Nueva"),
  "reservas.consultas.estado_en_seguimiento": texto("En seguimiento"),
  "reservas.consultas.estado_reservada": texto("Reservada"),
  "reservas.consultas.estado_descartada": texto("Descartada"),
  "reservas.consultas.recibida": texto("Recibida"),
  "reservas.consultas.entrada_pasada": texto("La fecha de entrada ya pasó"),
  "reservas.consultas.nombre": texto("Nombre"),
  "reservas.consultas.telefono": texto("Teléfono"),
  "reservas.consultas.email": texto("Correo"),
  "reservas.consultas.entrada": texto("Entrada"),
  "reservas.consultas.salida": texto("Salida"),
  "reservas.consultas.adultos": texto("Adultos"),
  "reservas.consultas.menores": texto("Menores"),
  "reservas.consultas.mensaje": texto("Mensaje"),
  "reservas.consultas.guardar": texto("Guardar"),
  "reservas.consultas.atender": texto("Atender"),
  "reservas.consultas.retomar": texto("Retomar"),
  "reservas.consultas.descartar": texto("Descartar"),
  "reservas.consultas.motivo": texto("Motivo (opcional)"),
  "reservas.consultas.motivo_visto": texto("Motivo"),
  "reservas.consultas.cancelar": texto("Cancelar"),
  "reservas.consultas.cerrar": texto("Cerrar"),
  "reservas.consultas.crear_cliente": texto("Crear cliente"),
  "reservas.consultas.ver_cliente": texto("Ver cliente"),
  "reservas.consultas.ficha_alta": { ...texto("alta {fecha}"), marcadores: ["fecha"] },
  "reservas.consultas.elegir_sucursal": texto("Elegí una sucursal para cargar la consulta"),
  "reservas.error.consulta_cambio": texto("Otra persona cambió esta consulta. Volvé a abrirla"),
  "reservas.error.consulta_contacto": texto("Cargá un teléfono o un correo válido"),
  "reservas.error.consulta_fechas": texto(
    "Revisá las fechas: la entrada no puede ser pasada y la salida va después",
  ),
  "reservas.error.consulta_personas": texto("Revisá la cantidad de adultos y menores"),
  "reservas.error.consulta_nombre": texto("Revisá el nombre"),
  "reservas.error.consulta_mensaje": texto(
    "Revisá el mensaje: no admite emojis ni = @ * _, y no empieza con + ni -",
  ),
  "reservas.error.consulta_motivo": texto(
    "Revisá el motivo: lleva letras, sin emojis ni signos como ? ! % $",
  ),
} as const;
