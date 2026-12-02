import { useEffect, useState, type RefObject } from "react";
import {
  indicadorDeHoja,
  type IndicadorDeHoja,
} from "../../../../../src/capacidades/experiencia/vidriera/capa-de-libro";

const SIN_INDICADOR: IndicadorDeHoja = indicadorDeHoja({
  alturaTotal: 0,
  alturaVisible: 0,
  desplazamiento: 0,
});

/**
 * El indicador de «hay más» (riel y degradé) de UNA hoja que se desplaza por dentro: se mide al montar, al desplazar y al cambiar de tamaño. Lo usa la guía de opciones; el Libro mide la hoja de la
 * página activa por su cuenta porque cambia de hoja al pasar de página.
 */
export function useIndicadorDeHoja(hoja: RefObject<HTMLElement | null>): IndicadorDeHoja {
  const [indicador, setIndicador] = useState(SIN_INDICADOR);
  useEffect(() => {
    const elemento = hoja.current;
    if (elemento === null) return undefined;
    function medir() {
      const nuevo = indicadorDeHoja({
        alturaTotal: elemento?.scrollHeight ?? 0,
        alturaVisible: elemento?.clientHeight ?? 0,
        desplazamiento: elemento?.scrollTop ?? 0,
      });
      setIndicador((actual) =>
        actual.hayRiel === nuevo.hayRiel &&
        actual.hayMasAbajo === nuevo.hayMasAbajo &&
        actual.pulgarInicio === nuevo.pulgarInicio &&
        actual.pulgarAlto === nuevo.pulgarAlto
          ? actual
          : nuevo,
      );
    }
    medir();
    elemento.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir);
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    observador?.observe(elemento);
    return () => {
      elemento.removeEventListener("scroll", medir);
      window.removeEventListener("resize", medir);
      observador?.disconnect();
    };
  }, [hoja]);
  return indicador;
}
