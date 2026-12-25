import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de la pantalla de tolerancias de compras. */
export function textosDeTolerancias() {
  return {
    titulo: texto({}, "roles.accion.compras.configurar_tolerancias"),
    diferencias: texto({}, "roles.accion.diferencias_de_compra.ver"),
    cantidad: texto({}, "compras.tolerancia.cantidad"),
    precio: texto({}, "compras.tolerancia.precio"),
    importe: texto({}, "compras.tolerancia.importe"),
    recepcion: texto({}, "compras.tolerancia.recepcion"),
    guardar: texto({}, "catalogo.accion.guardar"),
  };
}

export type TextosDeTolerancias = ReturnType<typeof textosDeTolerancias>;
