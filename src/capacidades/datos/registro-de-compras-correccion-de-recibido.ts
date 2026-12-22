import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * «Corregir lo recibido» del registro de datos (ver `registro.ts`), en su propio archivo: el de Compras está en su tope de líneas.
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const CORREGIR_COMPRA = ["compras.corregir"] as const;
const CORREGIR_LO_RECIBIDO =
  "apps/web/ui/plantillas/compras/recepciones/CorregirLoRecibido.cliente.tsx";
const DE_CORREGIR_LO_RECIBIDO = (para: string): Proposito => ({
  para,
  fuente:
    "Decisión del dueño del 25/11/2026 (chat del orquestador, a asentar en `decisiones-del-dueno-2026-11.md`): se corrige lo recibido con un registro nuevo, el motivo es una lista corta (error de carga, reparto interno, faltante del proveedor) más una nota opcional y corrigen gerente y administrador (`compras.corregir`); maqueta «Tomar el costo» (Artifact privado, estado «Corregir», DEC-0937 y DEC-0938).",
});

export const DATOS_DE_COMPRAS_CORRECCION_DE_RECIBIDO = {
  "cantidad-recibida-corregida": {
    // La cantidad es la misma de todo el módulo (hasta 4 decimales, mayor que cero, en la unidad de stock): la regla vive UNA vez en `decimal.ts` y el servidor la vuelve a aplicar con el tope de lo conciliado y la existencia.
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DE_CORREGIR_LO_RECIBIDO(
        "La cantidad que de verdad llegó de una línea de una recepción confirmada, en la unidad de stock; reemplaza a la vigente con un registro de corrección.",
      ),
    ],
    consumidores: [CORREGIR_LO_RECIBIDO],
    ponerPor: CORREGIR_COMPRA,
    requiere: REQUIERE_COMPRAS,
  },
  "causa-de-correccion-de-lo-recibido": {
    // Las tres causas viven UNA vez, en el dominio (`CAUSAS_DE_CORRECCION`): la pantalla las ofrece y el servidor solo acepta una de ellas (la base repite la lista con una prueba que falla si difieren).
    ficha: "src/modulos/compras/dominio/correccion-de-lo-recibido.ts",
    propositos: [
      DE_CORREGIR_LO_RECIBIDO(
        "Por qué se corrige lo recibido: error de carga, reparto interno o faltante del proveedor (separa en los reportes lo que se le reclama al proveedor de lo que no).",
      ),
    ],
    consumidores: [CORREGIR_LO_RECIBIDO],
    ponerPor: CORREGIR_COMPRA,
    requiere: REQUIERE_COMPRAS,
  },
  "nota-de-correccion-de-lo-recibido": {
    // El largo máximo y el conjunto permitido viven UNA vez, en el dominio (`MAXIMO_DE_LA_NOTA_DE_CORRECCION`, `leerCorreccionDeLoRecibido`); el servidor vuelve a validar.
    ficha: "src/modulos/compras/dominio/correccion-de-lo-recibido.ts",
    propositos: [
      DE_CORREGIR_LO_RECIBIDO("Nota opcional de una línea corregida, de una sola línea."),
    ],
    consumidores: [CORREGIR_LO_RECIBIDO],
    ponerPor: CORREGIR_COMPRA,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Record<string, DefinicionDeDato>;
