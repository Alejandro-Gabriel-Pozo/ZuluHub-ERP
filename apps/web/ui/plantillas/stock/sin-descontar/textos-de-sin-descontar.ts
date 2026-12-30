import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Ventas sin descontar», resueltos en un solo lugar para la página y sus pruebas. */
export function textosDeSinDescontar() {
  return {
    pantalla: texto({}, "stock.sin_descontar.pantalla"),
    vacio: texto({}, "stock.sin_descontar.vacio"),
    hayMas: texto({}, "stock.sin_descontar.hay_mas"),
    cantidad: texto({}, "stock.sin_descontar.cantidad"),
    descontar: texto({}, "stock.sin_descontar.descontar"),
    yaAjustado: texto({}, "stock.sin_descontar.ya_ajustado"),
    confirmar: texto({}, "ventas.venta.validar"),
    motivos: {
      SIN_DEPOSITO_DE_VENTA: texto({}, "stock.sin_descontar.motivo_sin_deposito"),
      DIMENSION_DISTINTA: texto({}, "stock.sin_descontar.motivo_unidad"),
      CONVERSION_NO_EXACTA: texto({}, "stock.sin_descontar.motivo_conversion"),
      RECETA_DEMASIADO_ANIDADA: texto({}, "stock.sin_descontar.motivo_niveles"),
      OPCION_CON_CONSUMO_EN_VENTA_POR_PESO: texto({}, "stock.sin_descontar.motivo_por_peso"),
    } as Readonly<Record<string, string>>,
  };
}
