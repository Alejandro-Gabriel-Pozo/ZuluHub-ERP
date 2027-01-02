/** Lo que suman «Cargar reserva» y «Reserva» para avisar por capacidad, recomendar el tipo y avisar del precio (DEC-RES-227). */

const DEL_CONSEJO = {
  decidio:
    "el dueño, 02/01/2027: avisar por capacidad y recomendar el tipo; textos SUPUESTO (DEC-RES-227)",
  donde:
    "Pedernal-docs: pedido del dueño del 02/01/2027 (acta por asentar) y arquitectura/decisiones/registro/DEC-RES-227.json del repositorio de código",
} as const;
const de = {
  usos: ["aviso por capacidad y avisos de precio (modelo-del-consejo.ts, modelo-del-precio.ts)"],
  fuente: DEL_CONSEJO,
};

export const TEXTOS_DE_LA_FICHA_DEL_CONSEJO = {
  "reservas.consejo.admite": de,
  "reservas.capacidad.resumen.adulto": de,
  "reservas.capacidad.resumen.adultos": de,
  "reservas.capacidad.resumen.menor": de,
  "reservas.capacidad.resumen.menores": de,
  "reservas.capacidad.resumen.plaza": de,
  "reservas.capacidad.resumen.plazas": de,
  "reservas.consejo.salida_al_editar": de,
  "reservas.consejo.salida_al_cargar": de,
  "reservas.consejo.varias": de,
  "reservas.consejo.no_alcanzan": de,
  "reservas.consejo.repartir": de,
  "reservas.consejo.recomendado": de,
  "reservas.consejo.otros": de,
  "reservas.consejo.elegir": de,
};

/** Los que además solo se ven en «Reserva»: los de precio. */
export const TEXTOS_DE_PRECIO_DE_LA_RESERVA = {
  "reservas.reserva.sin_tarifa": {
    usos: ["sin tarifa que sirva, a quien puede crearla"],
    fuente: {
      decidio:
        "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ningún mensaje deja sin salida (DEC-RES-171)",
      donde:
        "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-171.json del repositorio de código",
    },
  },
  "reservas.consejo.precio_no_cambia": de,
  "reservas.consejo.precio_no_cambia_sin_permiso": de,
  "reservas.consejo.sin_precio_para_adultos": de,
};

export const ARCHIVOS_DEL_CONSEJO = [
  "apps/web/ui/plantillas/reservas/ConsejoDeLaTarjeta.cliente.tsx",
  "apps/web/ui/plantillas/reservas/modelo-del-consejo.ts",
  "apps/web/ui/plantillas/reservas/useConsejoDelGrupo.ts",
] as const;

/** Lo que suma «Reserva»: el consejo y los avisos de precio. */
export const TEXTOS_DEL_CONSEJO_EN_RESERVA = {
  ...TEXTOS_DE_LA_FICHA_DEL_CONSEJO,
  ...TEXTOS_DE_PRECIO_DE_LA_RESERVA,
};
