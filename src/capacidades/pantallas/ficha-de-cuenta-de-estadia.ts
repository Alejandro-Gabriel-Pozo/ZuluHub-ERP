import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «CUENTA DE LA ESTADÍA» (DEC-RES-115): los cargos, el saldo y las noches sin pasar de una habitación, con una sola acción. No tiene fila de menú: se llega con «Ver cuenta» desde la
 * ficha de la reserva. La comprueba `test/web/ficha-de-reservas.test.ts`.
 */
const DEL_DUENO = {
  decidio: "el dueño, 26/12/2026: la pantalla y sus textos (DEC-RES-115)",
  donde:
    "Pedernal-docs: acta A-84; arquitectura/decisiones/registro/DEC-RES-115.json del repositorio de código",
} as const;
const YA_APROBADO = {
  decidio: "el dueño, textos ya aprobados en otras pantallas, que se reusan tal cual",
  donde:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md; src/capacidades/vocabulario",
} as const;
const DEL_FOLIO = {
  decidio: "orquestador, 31/12/2026: a confirmar por el dueño (DEC-RES-180)",
  donde: "arquitectura/decisiones/registro/DEC-RES-180.json",
} as const;
const A_CONFIRMAR = {
  decidio: "orquestador, 30/12/2026: a confirmar por el dueño (DEC-RES-154)",
  donde: "arquitectura/decisiones/registro/DEC-RES-154.json",
} as const;
const CON_SALIDA = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ningún mensaje deja sin salida (DEC-RES-171)",
  donde: "arquitectura/decisiones/registro/DEC-RES-171.json",
} as const;
const EN_FACTURAR = "apps/web/app/s/app/(operacion)/reservas/cuenta/facturar/page.tsx";
const USO = "apps/web/ui/plantillas/reservas/modelo-de-la-cuenta.ts";
const de = <F>(fuente: F) => ({ usos: [USO], fuente });

export const FICHA_DE_CUENTA_DE_ESTADIA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/cuenta/page.tsx",
    "apps/web/app/s/app/acciones-de-cuenta-de-estadia.ts",
    "apps/web/servidor/cuenta-de-estadia.ts",
    "apps/web/ui/plantillas/reservas/PantallaDeLaCuenta.tsx",
    "apps/web/ui/plantillas/reservas/HojaDeAnularLaSena.cliente.tsx",
    "apps/web/app/s/app/acciones-de-anular-sena.ts",
    "apps/web/ui/plantillas/reservas/DevolverLaSena.cliente.tsx",
    "apps/web/app/s/app/acciones-de-devolver-sena.ts",
    "apps/web/app/s/app/(operacion)/reservas/cuenta/resolver-la-sena.tsx",
    "apps/web/ui/plantillas/reservas/ResolverLaSena.cliente.tsx",
    "apps/web/app/s/app/acciones-de-resolver-sena.ts",
    "apps/web/servidor/resolucion-de-sena.ts",
    "apps/web/ui/plantillas/reservas/BotonDePasarNoches.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VolverALaReserva.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-la-cuenta.ts",
    "apps/web/ui/plantillas/reservas/modelo-del-folio.ts",
    "apps/web/ui/plantillas/reservas/LineasDelFolio.tsx",
    "apps/web/ui/plantillas/reservas/enlace-a-la-cuenta.ts",
    "apps/web/app/s/app/(operacion)/reservas/cuenta/facturar/page.tsx",
    "apps/web/app/s/app/acciones-de-factura-de-estadia.ts",
    "apps/web/servidor/factura-de-estadia.ts",
    "apps/web/ui/plantillas/facturacion/PantallaDeFacturarEstadia.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/modelo-de-factura-de-estadia.ts",
    "apps/web/ui/plantillas/facturacion/useLecturaDeLaEstadia.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/ReleerAlVolver.cliente.tsx",
  ],
  rutas: ["/reservas/cuenta", "/reservas/cuenta/facturar"],
  titulo: "reservas.cuenta.titulo",
  acceso: "folios.ver",
  botones: [
    {
      id: "pasar-noches",
      texto: "reservas.cuenta.pasar",
      hace: { envia: "estadias.liquidar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  estadoDeLaFicha: "EN_CONSTRUCCION",
  textos: {
    "reservas.cuenta.titulo": de(DEL_DUENO),
    "reservas.cuenta.noches_sin_pasar": de(DEL_DUENO),
    "reservas.cuenta.sin_cargos": de(DEL_DUENO),
    "reservas.cuenta.se_puede_desde": de(DEL_DUENO),
    "reservas.cuenta.falta_documento": de(DEL_DUENO),
    "reservas.cuenta.primero_cliente": de(DEL_DUENO),
    "reservas.cuenta.primero_entrada": de(DEL_DUENO),
    "reservas.reserva.vincular_cliente": de(YA_APROBADO),
    "reservas.reserva.ver_reserva": de(YA_APROBADO),
    "reservas.cuenta.saldo_sin_noches": de(DEL_DUENO),
    "catalogo.precio.sin_precio": de(YA_APROBADO),
    "reservas.calendario.noche": de(YA_APROBADO),
    "reservas.calendario.noches": de(YA_APROBADO),
    "reservas.reserva.poner_precio": de(YA_APROBADO),
    "reservas.cuenta.pasar": de(YA_APROBADO),
    "ventas.ticket.cobros": de(YA_APROBADO),
    // «Anular» una seña (T7): los textos de anular un ingreso y un ticket, reusados tal cual.
    "ventas.ticket.anular": de(YA_APROBADO),
    "ventas.ticket.anulado": de(YA_APROBADO),
    "ventas.ticket.motivo": de(YA_APROBADO),
    "caja.ingreso.anular_solo_si": de(YA_APROBADO),
    "caja.accion.cancelar": de(YA_APROBADO),
    "vidriera.producto.cerrar": de(YA_APROBADO),
    "conexion.no_se_puede_enviar": de(YA_APROBADO),
    // «Devolver» una seña (dueño 29/12): la hoja es la de devolver un ingreso de Caja, con sus textos.
    "reservas.cuenta.devuelto": de(DEL_DUENO),
    "ventas.ticket.devolver": de(YA_APROBADO),
    "cuenta_corriente.cobro.caja": de(YA_APROBADO),
    "ventas.error.caja_cerrada": de(YA_APROBADO),
    "caja.sesion.abrir": de(YA_APROBADO),
    "catalogo.dato.sin_elegir": de(YA_APROBADO),
    // La seña de una cancelada: «Retener», «Dejar a favor del cliente» y anular eso (DEC-RES-134).
    "reservas.sena.titulo": de(DEL_DUENO),
    "reservas.sena.retener": de(DEL_DUENO),
    "reservas.sena.dejar_a_favor": de(DEL_DUENO),
    "reservas.sena.propuesto": de(DEL_DUENO),
    "reservas.sena.retenido": de(A_CONFIRMAR),
    "reservas.sena.dejado_a_favor": de(A_CONFIRMAR),
    "reservas.error.sena_supera": de(A_CONFIRMAR),
    "reservas.error.sena_cambio": de(A_CONFIRMAR),
    "reservas.error.senas_apagadas": de(A_CONFIRMAR),
    "reservas.error.penalidad_facturada": de(A_CONFIRMAR),
    "ventas.cobro.importe": de(YA_APROBADO),
    "fiscal.pantalla.emitir_titulo": de(YA_APROBADO),
    "fiscal.pantalla.aviso_no_suma_deuda": de({
      decidio:
        "el dueño, 29/12/2026 (DEC-CCL-047): «Esta factura no suma deuda en la cuenta del cliente.»",
      donde: "arquitectura/decisiones/autorizaciones-del-dueno.md, C10",
    }),
    // El folio abierto: por qué sigue abierta (SUPUESTO, DEC-RES-180).
    "ventas.cobro.falta_cobrar": de(YA_APROBADO),
    "reservas.folio.a_favor": de(DEL_FOLIO),
    "reservas.folio.factura_pendiente": de(DEL_FOLIO),
    "reservas.folio.pendiente_a_cuenta": de(DEL_FOLIO),
    "reservas.folio.resto_a_cuenta": de(DEL_FOLIO),
    "reservas.folio.ver_factura": de(DEL_FOLIO),
    "cuenta_corriente.habilitar.titulo": { usos: [EN_FACTURAR], fuente: CON_SALIDA },
    "roles.accion.cuenta_corriente.administrar": { usos: [EN_FACTURAR], fuente: CON_SALIDA },
    "reservas.cargar_reserva.pedirlo": { usos: [EN_FACTURAR], fuente: CON_SALIDA },
    "reservas.tarifas.titulo": de(CON_SALIDA),
    "reservas.reserva.sin_tarifa": de(CON_SALIDA),
    "fiscal.pantalla.estadia_ya_facturada": {
      usos: ["apps/web/ui/plantillas/facturacion/useLecturaDeLaEstadia.cliente.tsx"],
      fuente: {
        decidio:
          "el dueño, 25/12/2026 (textos de la factura de la estadía, texto 7) y 29/12/2026 (respuestas 13 d y e)",
        donde: "Pedernal-docs; arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-94",
      },
    },
  },
} as const satisfies FichaDePantalla;
