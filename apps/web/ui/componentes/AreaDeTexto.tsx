import type { ChangeEvent } from "react";
import type { DatoDeCampo } from "../../../../src/capacidades/datos/registro";
import estilos from "./AreaDeTexto.module.css";
import { CajaDeCampo } from "./CajaDeCampo";

/** Cómo se nombra: con su etiqueta visible (y ayuda y error), o con un título que ya está en la pantalla (el campo sale sin caja). */
type Nombrado =
  | Readonly<{
      etiqueta: string;
      ayuda?: string | undefined;
      error?: string | undefined;
      idDelTitulo?: undefined;
      invalido?: undefined;
    }>
  | Readonly<{
      /** El `id` del título visible que nombra al campo. */
      idDelTitulo: string;
      /** Marca el campo como inválido; el texto del motivo lo dice la pantalla. */
      invalido?: boolean | undefined;
      etiqueta?: undefined;
      ayuda?: undefined;
      error?: undefined;
    }>;

/** Se escribe en él, o solo se muestra para leerlo y copiarlo. */
type Edicion =
  | Readonly<{ soloLectura?: false | undefined; alCambiar: (valor: string) => void }>
  | Readonly<{ soloLectura: true; alCambiar?: undefined }>;

export type PropsDeAreaDeTexto = Nombrado &
  Edicion &
  Readonly<{
    /** Qué dato pide el campo: un `IdDeDato` del registro de datos o `"pendiente"` (deuda registrada). Obligatorio: sin dato no hay campo. */
    dato: DatoDeCampo;
    valor: string;
    nombre?: string | undefined;
    deshabilitado?: boolean;
    id?: string | undefined;
    filas?: number | undefined;
    /** La clase de la pantalla, en lugar de la del componente (para que se vea como ya se veía). */
    clase?: string | undefined;
    /** Cuántos caracteres admite el navegador: el tope de la primitiva del dato. Es ayuda, no validación (la regla es del servidor). */
    largoMaximo?: number | undefined;
    requerido?: boolean | undefined;
    autoComplete?: "off" | undefined;
    /** `"off"` para textos que distinguen mayúsculas: el teclado no corrige, no capitaliza ni marca la ortografía. */
    autoCapitalize?: "off" | undefined;
    revisarOrtografia?: false | undefined;
  }>;

/**
 * Texto de varias líneas con etiqueta y error asociados por ARIA. Es un componente de campo (`COMPONENTES_DE_CAMPO`): quien lo usa dice
 * qué dato pide. Previene el `<textarea>` crudo sin dato.
 */
export function AreaDeTexto(props: PropsDeAreaDeTexto) {
  const {
    valor,
    alCambiar,
    nombre,
    deshabilitado = false,
    id,
    filas,
    clase,
    largoMaximo,
    requerido,
    autoComplete,
    autoCapitalize,
    revisarOrtografia,
    soloLectura,
  } = props;
  const comunes = {
    className: clase ?? estilos["entrada"],
    name: nombre,
    rows: filas,
    maxLength: largoMaximo,
    value: valor,
    readOnly: soloLectura,
    disabled: deshabilitado,
    autoComplete,
    autoCapitalize,
    autoCorrect: autoCapitalize === "off" ? "off" : undefined,
    spellCheck: autoCapitalize === "off" ? false : revisarOrtografia,
    onChange:
      alCambiar === undefined
        ? undefined
        : (evento: ChangeEvent<HTMLTextAreaElement>) => {
            alCambiar(evento.target.value);
          },
  };
  if (props.idDelTitulo !== undefined) {
    return (
      <textarea
        {...comunes}
        id={id}
        aria-labelledby={props.idDelTitulo}
        aria-invalid={props.invalido === true ? true : undefined}
        aria-required={requerido}
      />
    );
  }
  return (
    <CajaDeCampo
      etiqueta={props.etiqueta}
      obligatorio={undefined}
      ayuda={props.ayuda}
      error={props.error}
      control={(datos) => (
        <textarea {...datos} {...comunes} aria-required={requerido ?? datos["aria-required"]} />
      )}
    />
  );
}
