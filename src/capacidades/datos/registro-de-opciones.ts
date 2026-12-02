import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos nuevos de las pantallas de opciones del administrador (descripción de la opción y aparición del grupo en la guía), en su propio archivo para que `registro-de-productos.ts` no pase el tope
 * de líneas por archivo. `registro.ts` los junta con el resto. Fuente: la maqueta «Opciones del administrador» (versión 3), aprobada por el dueño el 02/12/2026, y DEC-CAT-021, DEC-CAT-023 y DEC-CAT-024.
 */

const REQUIERE_CATALOGO = { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] } as const;
const FORMULARIO_DE_GRUPO =
  "apps/web/ui/plantillas/catalogo/FormularioDeGrupoDeOpciones.cliente.tsx";
const OPCIONES_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "DEC-CAT-024 (arquitectura/decisiones/registro/DEC-CAT-024.json): la maqueta «Opciones del administrador» (versión 3), aprobada por el dueño el 02/12/2026 («Aprobado»), sobre DEC-CAT-021 (ficha de opción) y DEC-CAT-023 (la guía, explícita por grupo); permiso `opciones.editar`.",
});

export const DATOS_DE_OPCIONES = {
  "descripcion-de-opcion": {
    // La descripción vive en la ficha de la opción (una por empresa, grupo y nombre), no en cada plato; el largo y lo permitido viven una vez, en esta primitiva.
    ficha: "src/primitivas/texto/descripcion-de-opcion.ts",
    propositos: [
      OPCIONES_PROPOSITO(
        "Descripción breve de una opción («Rosa: tomate y crema»), hasta 120 caracteres: la leen en la carta pública todos los platos que usan esa opción. Vacía, la opción no tiene ficha.",
      ),
    ],
    consumidores: [FORMULARIO_DE_GRUPO],
    ponerPor: ["opciones.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "aparicion-en-la-guia-de-grupo-de-opciones": {
    ficha: "src/modulos/catalogo/dominio/modelo.ts",
    propositos: [
      OPCIONES_PROPOSITO(
        "Si el grupo de opciones aparece en la guía de la carta pública (salsas, guarniciones, aderezos y otras preparaciones). Nunca vale para la variante de medida.",
      ),
    ],
    consumidores: [FORMULARIO_DE_GRUPO],
    ponerPor: ["opciones.editar"],
    requiere: REQUIERE_CATALOGO,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
