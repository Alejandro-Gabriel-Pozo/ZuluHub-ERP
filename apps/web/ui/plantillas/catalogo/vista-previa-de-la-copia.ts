import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";

/** Lo que la hoja de copia muestra de lo que se traería: un grupo con sus opciones (el recargo, en texto decimal, o `null` si no lleva). */
export type GrupoDeVistaPreviaDeLaPantalla = Readonly<{
  nombre: string;
  clase: "VARIANTE" | "INCLUIDA" | "ADICIONAL";
  opciones: readonly Readonly<{ nombre: string; recargo: string | null }>[];
}>;

/** Un bloque de la vista previa de la hoja de copia: su título («Variantes» o «Grupos de opciones») y una línea por grupo («Guarnición: Papas fritas · Ensalada + $ 500,00»). */
export type BloqueDeVistaPrevia = Readonly<{ titulo: string; lineas: readonly string[] }>;

const opcionDeVistaPrevia = (op: Readonly<{ nombre: string; recargo: string | null }>): string =>
  `${op.nombre}${op.recargo === null ? "" : ` + ${formatearImporte(op.recargo)}`}`;

/** La vista previa en el formato de la maqueta (`loQueSeCopia`): `nombre: opción · opción`; en los grupos, con ` + $ recargo` cuando lo llevan. */
export function bloquesDeLaVistaPrevia(
  grupos: readonly GrupoDeVistaPreviaDeLaPantalla[],
  d: DiccionarioResuelto,
): readonly BloqueDeVistaPrevia[] {
  const variantes = grupos.filter((g) => g.clase === "VARIANTE");
  const comunes = grupos.filter((g) => g.clase !== "VARIANTE");
  return [
    {
      titulo: texto(d, "catalogo.opciones.variantes"),
      lineas: variantes.map((g) => `${g.nombre}: ${g.opciones.map((o) => o.nombre).join(" · ")}`),
    },
    {
      titulo: texto(d, "catalogo.opciones.grupos"),
      lineas: comunes.map((g) => `${g.nombre}: ${g.opciones.map(opcionDeVistaPrevia).join(" · ")}`),
    },
  ].filter((b) => b.lineas.length > 0);
}
