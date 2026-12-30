import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { textosDeFacturas } from "../facturas/textos-de-facturas";

export type TextosDeSinConfirmar = Readonly<{
  titulo: string;
  confirmar: string;
  vacio: string;
  iva: string;
  cancelar: string;
  cerrar: string;
  enviando: string;
  reintentar: string;
}>;

export function textosDeSinConfirmar(): TextosDeSinConfirmar {
  const f = textosDeFacturas();
  return {
    titulo: texto({}, "compras.sin_datos_fiscales.titulo"),
    confirmar: texto({}, "compras.sin_datos_fiscales.boton"),
    vacio: texto({}, "compras.sin_datos_fiscales.vacio"),
    iva: texto({}, "compras.factura.iva"),
    cancelar: f.cancelar,
    cerrar: f.cerrar,
    enviando: f.enviando,
    reintentar: f.reintentar,
  };
}
