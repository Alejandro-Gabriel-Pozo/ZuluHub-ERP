import type { Celda, HojaDePlanilla } from "../../../../../../src/primitivas/planilla/celda";
import { celdaParaMostrar, columnasNumericas } from "../libro-iva/modelo-del-libro-iva";

/**
 * El modelo de vista del informe de gasto (GS-4): pasa lo que arma el servidor (`gasto-por-rubro-web.ts`, lo MISMO que baja el Excel) a texto de pantalla. Puro: sin React ni servidor. No calcula ningún importe (muestra lo que devuelve el
 * servidor, con el formato de pesos de todas las pantallas) y un dato ausente es una celda vacía, nunca un cero. Las celdas se muestran con las mismas reglas que las del libro de IVA (una regla, un lugar).
 */

export type GastoPorRubroParaLaPantalla = Readonly<{
  /** Fechas civiles `AAAA-MM-DD` del período que se aplicó. */
  desde: string;
  hasta: string;
  principal: HojaDePlanilla;
  totales: readonly Celda[];
  /** La nota fiscal: viene siempre. */
  nota: string;
  conFactura: HojaDePlanilla;
}>;

export type TablaArmada = Readonly<{
  encabezados: readonly string[];
  numericas: readonly boolean[];
  filas: readonly (readonly string[])[];
}>;

const armar = (hoja: HojaDePlanilla): TablaArmada => ({
  encabezados: hoja.encabezados,
  numericas: columnasNumericas(hoja.filas, hoja.encabezados.length),
  filas: hoja.filas.map((f) => f.map(celdaParaMostrar)),
});

export type InformeArmado = Readonly<{
  principal: TablaArmada;
  totales: readonly string[];
  nota: string;
  conFactura: TablaArmada;
}>;

export function armarElInformeParaLaPantalla(informe: GastoPorRubroParaLaPantalla): InformeArmado {
  const principal = armar(informe.principal);
  return {
    // Los totales se alinean con las mismas columnas que la tabla (los importes a la derecha aunque no haya filas).
    principal: {
      ...principal,
      numericas: principal.encabezados.map((_, i) => informe.totales[i]?.tipo === "decimal"),
    },
    totales: informe.totales.map(celdaParaMostrar),
    nota: informe.nota,
    conFactura: armar(informe.conFactura),
  };
}
