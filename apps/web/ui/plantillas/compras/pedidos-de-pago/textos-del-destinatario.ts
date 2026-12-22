import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Elegir a quién se piden los pagos»: ninguno es nuevo (los tres ya estaban aprobados en el catálogo). */
export type TextosDelDestinatario = Readonly<{ email: string; guardar: string }>;

export function textosDelDestinatario(): TextosDelDestinatario {
  return {
    email: texto({}, "clientes.formulario.email"),
    guardar: texto({}, "catalogo.accion.guardar"),
  };
}
