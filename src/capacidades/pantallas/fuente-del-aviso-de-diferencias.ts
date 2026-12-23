/** La entrada de ficha del aviso al pagar con diferencias (DEC-COM-229): la usan las dos fichas donde se ve. */
export const textoDelAvisoDeDiferencias = (uso: string) =>
  ({
    "compras.diferencia.sin_resolver_al_pagar": {
      usos: [uso],
      fuente: {
        decidio:
          "el dueño: «Un aviso, sin bloqueo. Si tres vías»; el texto lo aceptó el orquestador por delegación (fila 173), DEC-COM-229",
        donde:
          "Pedernal-docs, decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-COM-229.json",
      },
    },
  }) as const;
