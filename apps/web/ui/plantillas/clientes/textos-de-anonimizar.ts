import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Anonimizar» una persona (DEC-CLI-001, 06/12/2026): los que el dueño aprobó sobre la maqueta `directorio-anonimizar-una-persona.html`; «Volver» y «Motivo» reusan los que ya
 * existen. Una sola función: la hoja, la vista de «anonimizada» y la ficha leen de acá, así que ningún texto se escribe a mano en una pantalla.
 */
export function textosDeAnonimizar(d: DiccionarioResuelto) {
  return {
    anonimizar: texto(d, "clientes.anonimizar.accion"),
    aviso: texto(d, "clientes.anonimizar.aviso"),
    motivo: texto(d, "stock.accion.motivo"),
    pedidoDocumentado: texto(d, "clientes.anonimizar.pedido_documentado"),
    volver: texto(d, "ventas.ticket.volver"),
    cerrar: texto(d, "vidriera.producto.cerrar"),
    motivoPedidoDelTitular: texto(d, "clientes.anonimizar.motivo_pedido_del_titular"),
    motivoBajaDeLaEmpresa: texto(d, "clientes.anonimizar.motivo_baja_de_la_empresa"),
    impedidaTitulo: texto(d, "clientes.anonimizar.impedida_titulo"),
    impedidaSaldo: texto(d, "clientes.anonimizar.impedida_saldo"),
    impedidaCuentaCorriente: texto(d, "clientes.anonimizar.impedida_cuenta_corriente"),
    impedidaOperacionesPendientes: texto(d, "clientes.anonimizar.impedida_operaciones_pendientes"),
    impedidaResolver: texto(d, "clientes.anonimizar.impedida_resolver"),
    hechaTitulo: texto(d, "clientes.anonimizar.hecha_titulo"),
    hechaEstado: texto(d, "clientes.anonimizar.hecha_estado"),
    hechaDatosPersonales: texto(d, "clientes.anonimizar.hecha_datos_personales"),
    hechaEliminados: texto(d, "clientes.anonimizar.hecha_eliminados"),
    hechaComprobantes: texto(d, "clientes.anonimizar.hecha_comprobantes"),
  };
}

export type TextosDeAnonimizar = ReturnType<typeof textosDeAnonimizar>;
