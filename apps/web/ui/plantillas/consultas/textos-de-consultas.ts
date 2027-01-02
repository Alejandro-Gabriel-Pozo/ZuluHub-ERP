import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Consultas» ya resueltos. Acá no se arma ningún texto nuevo. */
export function textosDeConsultas() {
  return {
    titulo: texto({}, "reservas.consultas.titulo"),
    cargar: texto({}, "reservas.consultas.cargar"),
    abiertas: texto({}, "reservas.consultas.abiertas"),
    descartadas: texto({}, "reservas.consultas.descartadas"),
    vacioAbiertas: texto({}, "reservas.consultas.vacio_abiertas"),
    vacioDescartadas: texto({}, "reservas.consultas.vacio_descartadas"),
    hayMas: texto({}, "reservas.consultas.hay_mas"),
    estados: {
      NUEVA: texto({}, "reservas.consultas.estado_nueva"),
      EN_SEGUIMIENTO: texto({}, "reservas.consultas.estado_en_seguimiento"),
      RESERVADA: texto({}, "reservas.consultas.estado_reservada"),
      DESCARTADA: texto({}, "reservas.consultas.estado_descartada"),
    },
    recibida: texto({}, "reservas.consultas.recibida"),
    entradaPasada: texto({}, "reservas.consultas.entrada_pasada"),
    nombre: texto({}, "reservas.consultas.nombre"),
    telefono: texto({}, "reservas.consultas.telefono"),
    email: texto({}, "reservas.consultas.email"),
    entrada: texto({}, "reservas.consultas.entrada"),
    salida: texto({}, "reservas.consultas.salida"),
    adultos: texto({}, "reservas.consultas.adultos"),
    menores: texto({}, "reservas.consultas.menores"),
    mensaje: texto({}, "reservas.consultas.mensaje"),
    guardar: texto({}, "reservas.consultas.guardar"),
    atender: texto({}, "reservas.consultas.atender"),
    retomar: texto({}, "reservas.consultas.retomar"),
    descartar: texto({}, "reservas.consultas.descartar"),
    motivo: texto({}, "reservas.consultas.motivo"),
    motivoVisto: texto({}, "reservas.consultas.motivo_visto"),
    elegirUna: texto({}, "selector.elegir_una_opcion"),
    cancelar: texto({}, "reservas.consultas.cancelar"),
    cerrar: texto({}, "reservas.consultas.cerrar"),
    crearCliente: texto({}, "reservas.consultas.crear_cliente"),
    verCliente: texto({}, "reservas.consultas.ver_cliente"),
    vincularCliente: texto({}, "reservas.reserva.vincular_cliente"),
    elegirSucursal: texto({}, "reservas.consultas.elegir_sucursal"),
    // Los mismos del cobro (DEC-RES-152).
    hayParecidas: texto({}, "reservas.cobro.fichas_parecidas"),
    fichaNueva: texto({}, "reservas.cobro.ficha_nueva"),
    mismoTelefono: texto({}, "reservas.cobro.mismo_telefono"),
  };
}

export type TextosDeConsultas = ReturnType<typeof textosDeConsultas>;
