import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import type { VistaDeCondicionDeVenta } from "./condicion-de-venta";

/**
 * Las casillas de la condición de venta (DEC-FIS-045, como en RCEL: se tildan una o varias). Sin estado propio: lo elegido lo guarda la pantalla.
 * `error` es el aviso genérico ya aprobado (`campoInvalido`) cuando no se tildó ninguna o el servidor la rechazó; se lee dentro del grupo.
 */
export function CampoDeCondicionDeVenta({
  vista,
  elegidas,
  alCambiar,
  error,
  deshabilitado = false,
}: Readonly<{
  vista: VistaDeCondicionDeVenta;
  elegidas: readonly string[];
  alCambiar: (elegidas: readonly string[]) => void;
  error?: string | undefined;
  deshabilitado?: boolean;
}>) {
  return (
    <GrupoDeOpciones
      dato="condicion-de-venta"
      nombre={vista.nombre}
      opciones={vista.opciones}
      valor={elegidas}
      alCambiar={alCambiar}
      varias
      notaDelGrupo={error}
      deshabilitado={deshabilitado}
    />
  );
}
