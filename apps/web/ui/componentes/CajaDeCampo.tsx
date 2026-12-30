import { useId, type ReactNode } from "react";
import { Icono } from "../iconos/Icono";
import estilos from "./CajaDeCampo.module.css";

export type PropsDeCajaDeCampo = Readonly<{
  /** La etiqueta es visible SIEMPRE (no alcanza un texto de ejemplo adentro del campo). */
  etiqueta: string;
  /**
   * La etiqueta no se ve pero sigue nombrando al campo para el lector de pantalla, y deja su renglón (para alinear con los campos vecinos que sí la muestran). Solo para filas repetidas
   * cuyo rótulo ya se ve en la primera (maqueta de Opciones); en cualquier otro campo la etiqueta se ve siempre.
   * Con `"sin-renglon"` tampoco ocupa lugar: para el campo de una celda cuyo rótulo es el encabezado de la columna («Compensar»).
   */
  rotuloSoloParaLector?: boolean | "sin-renglon" | undefined;
  /** Si el dato es obligatorio, el texto que lo dice («obligatorio»): se marca con texto, no solo con `*`. */
  obligatorio?: string | undefined;
  ayuda?: string | undefined;
  /** El error ya resuelto. Se asocia al control por `aria-describedby` y se marca `aria-invalid`. */
  error?: string | undefined;
  /** El campo queda marcado como inválido (`aria-invalid` y borde) SIN texto: para lo que ya dice el resto de la pantalla. Con `error`, el error manda. */
  invalido?: boolean | undefined;
  /** El id de un mensaje que está FUERA de la caja y explica este campo: se suma a `aria-describedby`. */
  descritoPor?: string | undefined;
  /** Dibuja el control con los datos que tiene que llevar para quedar asociado a la etiqueta y al error. */
  control: (datos: DatosDelControl) => ReactNode;
}>;

type DatosDelControl = Readonly<{
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
  "aria-required": true | undefined;
}>;

/** Etiqueta, ayuda y error alrededor de un control: lo común a Campo, CampoImporte y Selector. */
export function CajaDeCampo({
  etiqueta,
  rotuloSoloParaLector = false,
  obligatorio,
  ayuda,
  error,
  invalido = false,
  descritoPor,
  control,
}: PropsDeCajaDeCampo) {
  const id = useId();
  const idAyuda = `${id}-ayuda`;
  const idError = `${id}-error`;
  const hayAyuda = ayuda !== undefined && ayuda !== "";
  const hayError = error !== undefined && error !== "";
  const descripcion = [hayAyuda ? idAyuda : "", hayError ? idError : "", descritoPor ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={estilos["caja"]}>
      <label
        htmlFor={id}
        className={estilos[rotuloSoloParaLector === "sin-renglon" ? "soloLector" : "etiqueta"]}
      >
        {rotuloSoloParaLector === true ? (
          <>
            <span className={estilos["soloLector"]}>{etiqueta}</span>
            <span aria-hidden="true">{"\u00a0"}</span>
          </>
        ) : (
          etiqueta
        )}
        {obligatorio !== undefined ? (
          <span className={estilos["obligatorio"]}> ({obligatorio})</span>
        ) : null}
      </label>
      {control({
        id,
        "aria-describedby": descripcion === "" ? undefined : descripcion,
        "aria-invalid": hayError || invalido ? true : undefined,
        "aria-required": obligatorio !== undefined ? true : undefined,
      })}
      {hayAyuda ? (
        <p id={idAyuda} className={estilos["ayuda"]}>
          {ayuda}
        </p>
      ) : null}
      {hayError ? (
        <p id={idError} className={estilos["error"]}>
          <Icono clave="estado-peligro" tamano="chico" decorativo />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
