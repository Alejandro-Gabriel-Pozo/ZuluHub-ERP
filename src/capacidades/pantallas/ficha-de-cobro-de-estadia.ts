import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE «REGISTRAR COBRO» de una estadía (T5): el saldo, la caja, uno o varios medios y «Cobrar {importe}». No tiene fila de menú: se llega con «Registrar cobro» desde la habitación de la reserva.
 * No tiene textos propios: reusa los ya aprobados de los otros cobros. La comprueba `test/web/ficha-de-reservas.test.ts`.
 */
const DEL_29 = {
  decidio:
    "el dueño, 29/12/2026: los textos «Registrar cobros de reservas» y «Registrar cobro» (acta A-94, punto 10)",
  donde: "arquitectura/decisiones/autorizaciones-del-dueno.md (A-94) del repositorio de código",
} as const;
const YA_APROBADO = {
  decidio: "el dueño, textos ya aprobados en otras pantallas, que se reusan tal cual",
  donde:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md; src/capacidades/vocabulario",
} as const;
const PAGINA = "apps/web/app/s/app/(operacion)/reservas/cobro/page.tsx";
const TEXTO_A_CONFIRMAR = {
  decidio: "sesión, 30/12/2026: texto a confirmar hasta que el dueño lo apruebe (DEC-RES-153)",
  donde: "arquitectura/decisiones/registro/DEC-RES-153.json",
} as const;
const DE_LAS_PARECIDAS = {
  decidio:
    "el dueño: «Avisá fichas parecidas, sin vincular sola»; los rótulos son SUPUESTO (DEC-RES-157)",
  donde: "arquitectura/decisiones/registro/DEC-RES-157.json",
} as const;
const de = (
  fuente: typeof DEL_29 | typeof YA_APROBADO | typeof TEXTO_A_CONFIRMAR | typeof DE_LAS_PARECIDAS,
) => ({
  usos: [PAGINA],
  fuente,
});

export const FICHA_DE_COBRO_DE_ESTADIA = {
  archivos: [
    PAGINA,
    "apps/web/app/s/app/acciones-de-cobro-de-estadia.ts",
    "apps/web/servidor/cobro-de-la-estadia.ts",
    "apps/web/ui/plantillas/reservas/HojaDelCobroDeLaEstadia.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VolverALaReserva.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-del-cobro-de-la-estadia.ts",
  ],
  rutas: ["/reservas/cobro"],
  titulo: "reservas.reserva.registrar_cobro",
  acceso: "reservas.registrar_cobro",
  botones: [
    {
      id: "cobrar",
      texto: "cuenta_corriente.cobro.cobrar",
      hace: { envia: "reservas.registrar_cobro" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  estadoDeLaFicha: "EN_CONSTRUCCION",
  textos: {
    "reservas.reserva.registrar_cobro": de(DEL_29),
    "reservas.bloqueos.habitacion": de(YA_APROBADO),
    "cuenta_corriente.lista.saldo": de(YA_APROBADO),
    "cuenta_corriente.cobro.caja": de(YA_APROBADO),
    "cuenta_corriente.cobro.caja_opcion": de(YA_APROBADO),
    "cuenta_corriente.cobro.sin_caja": de(YA_APROBADO),
    "cuenta_corriente.cobro.entra_en_la_caja": de(YA_APROBADO),
    "cuenta_corriente.cobro.cobrar": de(YA_APROBADO),
    "ventas.envio.cobro_verificando": de(YA_APROBADO),
    "reservas.reserva.vincular_cliente": de(YA_APROBADO),
    "reservas.error.ficha_con_ese_documento": de(TEXTO_A_CONFIRMAR),
    "reservas.error.clientes_distintos": de(TEXTO_A_CONFIRMAR),
    "reservas.error.cobro_facturado_a_cuenta": {
      usos: ["rechazo: parte de la estadía ya está facturada a cuenta de una empresa"],
      fuente: {
        decidio:
          "el dueño: avisa y deja seguir «salvo que se duplique plata»; el texto es SUPUESTO (DEC-RES-173)",
        donde:
          "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md y arquitectura/decisiones/registro/DEC-RES-173.json del repositorio de código",
      },
    },
    "ventas.venta.ver_cuenta": de(YA_APROBADO),
    "reservas.cobro.fichas_parecidas": de(DE_LAS_PARECIDAS),
    "reservas.cobro.ficha_nueva": de(DE_LAS_PARECIDAS),
    "reservas.cobro.mismo_telefono": de(DE_LAS_PARECIDAS),
    "reservas.cobro.mismo_email": de(DE_LAS_PARECIDAS),
    "reservas.cobro.mismo_nombre": de(DE_LAS_PARECIDAS),
    "reservas.cobro.telefono_termina": de(DE_LAS_PARECIDAS),
    "reservas.cobro.documento_termina": de(DE_LAS_PARECIDAS),
    "selector.elegir_una_opcion": de(YA_APROBADO),
  },
} as const satisfies FichaDePantalla;
