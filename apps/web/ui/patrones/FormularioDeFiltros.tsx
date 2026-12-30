import type { ReactNode } from "react";
import { Boton } from "../componentes/Boton.cliente";
import estilos from "./FormularioDeFiltros.module.css";

export type PropsDeFormularioDeFiltros = Readonly<{
  /** Adónde envía el formulario (GET): la lista, con los filtros en la dirección. */
  accion: string;
  /** El texto del botón de envío, ya resuelto («Aplicar filtros»). */
  aplicar: string;
  /** Marca el formulario como búsqueda (`role="search"`) cuando lleva un campo de texto para buscar. */
  buscador?: boolean;
  /** Una clase propia de la lista para el acomodo de sus campos (p. ej. todos en una fila en el escritorio). */
  clase?: string | undefined;
  /** El aspecto del botón de envío; sin decirlo, el primario. `secundaria` para las pantallas que ya tienen otra acción principal. */
  variante?: "primaria" | "secundaria";
  /** El botón de envío apagado (p. ej. mientras falta un dato obligatorio). */
  deshabilitado?: boolean;
  /** Los campos: cada uno con su `name`, su `dato` y su estado (los guarda quien usa el formulario). */
  children: ReactNode;
}>;

/**
 * El esqueleto de los filtros de una lista: un formulario GET que anda sin JavaScript (cada campo lleva su `name` y el botón es de envío), los campos que le pasan y el botón al final.
 * No guarda estado ni lleva reglas: los campos controlados y su `dato` (literal, chequeado por `campos-con-dato`) los pone cada lista, y lo permitido lo decide el servidor. Una sola copia del
 * formulario y del renglón del botón, que repetían las listas de compras y de productos.
 */
export function FormularioDeFiltros({
  accion,
  aplicar,
  buscador = false,
  clase,
  variante = "primaria",
  deshabilitado = false,
  children,
}: PropsDeFormularioDeFiltros) {
  return (
    <form
      method="get"
      action={accion}
      {...(buscador ? { role: "search" } : {})}
      className={clase === undefined ? estilos["formulario"] : `${estilos["formulario"]} ${clase}`}
    >
      {children}
      <div className={estilos["acciones"]}>
        <Boton tipo="submit" variante={variante} deshabilitado={deshabilitado}>
          {aplicar}
        </Boton>
      </div>
    </form>
  );
}
