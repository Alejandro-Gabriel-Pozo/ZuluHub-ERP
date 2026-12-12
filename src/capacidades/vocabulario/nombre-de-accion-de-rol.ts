import type { FuenteDeTexto, UsosDeTexto } from "./uso-y-fuente-de-texto";

/** Dónde se usa el nombre de una acción: la casilla de la ficha de un rol (`textoDeLaAccion`). Uno solo para todos los nombres de acciones (`textos-de-acciones-de-roles.ts` y los de cada módulo). */
const USO: UsosDeTexto = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/roles/modelo-de-roles.ts",
    nombre: "textoDeLaAccion",
  },
];

/** Un nombre de acción con su uso y su fuente. */
export const nombreDeAccionDeRol = (
  porDefecto: string,
  largoMaximo: number | undefined,
  fuente: FuenteDeTexto,
) =>
  ({
    porDefecto,
    usos: USO,
    fuente,
    ...(largoMaximo === undefined ? {} : { largoMaximo }),
  }) as const;
