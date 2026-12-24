/** Los textos que acompañan a «Cobrar» apagado en la ficha de la mesa (DEC-SAL-017 y DEC-SAL-020), en su propio archivo para que `ficha-de-la-mesa.ts` no pase del tope de líneas. */
export const TEXTOS_DE_COBRAR_DE_LA_MESA = {
  "salon.texto.mesa_enviar_antes_de_cobrar": {
    usos: ["junto a «Cobrar» apagado, con platos «Para enviar»"],
    fuente: {
      decidio:
        "el dueño, 24/12/2026 (texto de «Cobrar» apagado con platos sin enviar; reemplaza al de acta A-66, punto B5)",
      donde:
        "Pedernal-docs: respuesta del dueño del 24/12/2026 transmitida por el orquestador (punto B5) y arquitectura/decisiones/registro/DEC-SAL-017.json del repositorio de código",
    },
  },
  "salon.texto.mesa_pedir_antes_de_cobrar": {
    usos: ["junto a «Cobrar» apagado, con platos solo en espera"],
    fuente: {
      decidio:
        "el dueño, 24/12/2026 (hoja 7, punto 2: el texto de «Cobrar» apagado por platos en espera)",
      donde:
        "Pedernal-docs: respuesta del dueño del 24/12/2026 transmitida por el orquestador (hoja 7, punto 2) y arquitectura/decisiones/registro/DEC-SAL-020.json del repositorio de código",
    },
  },
} as const;
