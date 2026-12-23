/** La casilla «Devolver sin nota de crédito» de la hoja «Devolver» (C2, DEC-VEN-112), en su archivo para que el de caja no pase de 400 líneas; `DATOS_DE_CAJA` la incluye. */
export const DATOS_DE_DEVOLVER_SIN_NOTA = {
  "devolver-sin-nota-de-credito": {
    // Sí o no: no tiene forma ni largo que validar; la frontera web solo lee un booleano.
    ficha: "src/composicion/entradas-de-devolver.ts",
    propositos: [
      {
        para: "Pedir la excepción de devolver dinero de un ticket facturado sin la nota de crédito que lo respalde; exige motivo y queda quién, cuándo y cuánto.",
        fuente:
          "Pedernal-docs/11-especificaciones/caja-y-cobros.md (devoluciones); la excepción sin nota de crédito es DEC-VEN-112 (dueño, 17/12/2026)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/tickets-del-dia/HojaDeDevolver.cliente.tsx"],
    ponerPor: ["devoluciones.registrar_sin_nota_de_credito"],
    requiere: { modulo: "caja", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const;
