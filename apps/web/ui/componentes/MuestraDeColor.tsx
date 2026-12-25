import type { DatoDeCampo } from "../../../../src/capacidades/datos/registro";
import estilos from "./MuestraDeColor.module.css";

export type PropsDeMuestraDeColor = Readonly<{
  /** Qué dato pide el campo: un `IdDeDato` del registro de datos o `"pendiente"` (deuda registrada). Obligatorio: sin dato no hay campo. */
  dato: DatoDeCampo;
  /** El nombre accesible del selector (no se dibuja). */
  etiqueta: string;
  /** `#rrggbb` en minúsculas: el selector nativo no admite otra cosa ni vacío. */
  valor: string;
  deshabilitado?: boolean;
  alCambiar: (valor: string) => void;
}>;

/**
 * El selector nativo de color (la muestra), que acompaña al campo de texto del mismo dato. Entrega el color en minúsculas. No valida:
 * eso es del servidor. Para escribir el color está `Campo`.
 */
export function MuestraDeColor({
  etiqueta,
  valor,
  deshabilitado = false,
  alCambiar,
}: PropsDeMuestraDeColor) {
  return (
    <input
      type="color"
      className={estilos["muestra"]}
      aria-label={etiqueta}
      value={valor}
      disabled={deshabilitado}
      onChange={(evento) => {
        alCambiar(evento.target.value.toLowerCase());
      }}
    />
  );
}
