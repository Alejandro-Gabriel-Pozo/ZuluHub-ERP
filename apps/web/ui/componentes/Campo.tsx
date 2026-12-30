import type { DatoDeCampo } from "../../../../src/capacidades/datos/registro";
import { CajaDeCampo } from "./CajaDeCampo";
import estilos from "./Campo.module.css";

export type PropsDeCampo = Readonly<{
  /** Qué dato pide el campo: un `IdDeDato` del registro de datos o `"pendiente"` (deuda registrada). Obligatorio: sin dato no hay campo. */
  dato: DatoDeCampo;
  etiqueta: string;
  /** La etiqueta solo para el lector de pantalla (ver `CajaDeCampo`): para las filas repetidas que ya muestran el rótulo arriba. */
  rotuloSoloParaLector?: boolean | undefined;
  valor: string;
  alCambiar: (valor: string) => void;
  nombre?: string | undefined;
  tipo?: "text" | "email" | "search" | "tel" | "url" | "date" | "time";
  /** Se llama al salir del campo (para guardar lo escrito sin un botón). El valor ya está en `valor`. */
  alSalir?: (() => void) | undefined;
  /** Con `tipo="date"`: la última fecha `aaaa-mm-dd` que ofrece el selector. Es ayuda, no validación (la regla es del servidor). */
  maximo?: string | undefined;
  /** Con `tipo="date"`: la primera fecha `aaaa-mm-dd` que ofrece el selector. Es ayuda, no validación (la regla es del servidor). */
  minimo?: string | undefined;
  autoComplete?: string | undefined;
  /** Cuántos caracteres admite el navegador: el tope de la primitiva del dato (la regla vive allá, nunca un número escrito acá). Es ayuda, no validación (la regla es del servidor). */
  largoMaximo?: number | undefined;
  /** `"off"` para códigos que distinguen mayúsculas: el teclado del celular no debe corregirlos ni capitalizarlos. */
  autoCapitalize?: "off" | undefined;
  inputMode?: "text" | "numeric" | "decimal" | "tel" | "email" | "search" | "url";
  obligatorio?: string | undefined;
  ayuda?: string | undefined;
  error?: string | undefined;
  /** Marca el campo como inválido sin mostrar ningún texto (`CajaDeCampo`). */
  invalido?: boolean | undefined;
  deshabilitado?: boolean;
  /** El id de un mensaje de afuera que explica este campo (`CajaDeCampo`). */
  descritoPor?: string | undefined;
}>;

/** Campo de texto con etiqueta visible y el error asociado por ARIA. Para importes está `CampoImporte`. */
export function Campo({
  etiqueta,
  rotuloSoloParaLector,
  valor,
  alCambiar,
  nombre,
  tipo = "text",
  alSalir,
  maximo,
  minimo,
  autoComplete,
  largoMaximo,
  autoCapitalize,
  inputMode,
  obligatorio,
  ayuda,
  error,
  invalido,
  descritoPor,
  deshabilitado = false,
}: PropsDeCampo) {
  return (
    <CajaDeCampo
      etiqueta={etiqueta}
      rotuloSoloParaLector={rotuloSoloParaLector}
      obligatorio={obligatorio}
      ayuda={ayuda}
      error={error}
      invalido={invalido}
      descritoPor={descritoPor}
      control={(datos) => (
        <input
          {...datos}
          className={estilos["entrada"]}
          type={tipo}
          max={maximo}
          min={minimo}
          name={nombre}
          value={valor}
          maxLength={largoMaximo}
          autoComplete={autoComplete}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCapitalize === "off" ? "off" : undefined}
          spellCheck={autoCapitalize === "off" ? false : undefined}
          inputMode={inputMode}
          disabled={deshabilitado}
          onBlur={alSalir}
          onChange={(evento) => {
            alCambiar(evento.target.value);
          }}
        />
      )}
    />
  );
}
