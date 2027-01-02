import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";

type Ficha = Readonly<{
  parteId: string;
  nombre: string;
  indistinguible: boolean;
  altaEn: Date | null;
}>;

/**
 * Cómo se lee cada ficha parecida. Si dos se leen igual, se les suma cuándo se dieron de alta; si aun así se leen
 * igual, no se pueden elegir (sería vincular a cualquiera).
 */
export function opcionesDeFichas<F extends Ficha>(
  fichas: readonly F[],
  porQue: (ficha: F) => string,
): readonly Readonly<{ parteId: string; etiqueta: string; indistinguible: boolean }>[] {
  const armadas = fichas.map((f) => {
    const alta =
      f.indistinguible && f.altaEn !== null
        ? `, ${texto({}, "reservas.consultas.ficha_alta", {
            fecha: fechaYHoraParaMostrar(f.altaEn.toISOString()),
          })}`
        : "";
    return {
      parteId: f.parteId,
      indistinguible: f.indistinguible,
      etiqueta: `${f.nombre} (${porQue(f)}${alta})`,
    };
  });
  return armadas.map((a) => ({
    ...a,
    indistinguible: a.indistinguible && armadas.filter((o) => o.etiqueta === a.etiqueta).length > 1,
  }));
}
