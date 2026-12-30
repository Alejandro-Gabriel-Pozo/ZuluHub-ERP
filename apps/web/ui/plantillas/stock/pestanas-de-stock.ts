import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { PESTANAS_CONSTRUIDAS, RUTAS_DE_STOCK, type PestanaDeStock } from "./rutas-de-stock";

type ClaveDePestana = Exclude<
  keyof typeof RUTAS_DE_STOCK,
  "entrada" | "cargaInicial" | "revisarConteo" | "corregirLote" | "reasignarLote"
>;

/** Las pestañas de Stock con sus textos (los títulos de cada pantalla, aprobados el 09/11/2026) y la actual marcada, solo las de pantallas construidas (`PESTANAS_CONSTRUIDAS`). El orden es el de la maqueta `stock.html`; «Lotes» va al final (`stock-lotes.html`) y «Valorizado» y «Diferencias observadas» después, solo con `conValorizado`. */
export function pestanasDeStock(
  actual: ClaveDePestana,
  /** «Valorizado» y «Diferencias observadas» solo se ofrecen a quien puede ver costos (`costos.ver`, DEC-STK-009 y DEC-STK-022): es una ayuda, el servidor igual decide. */
  conValorizado = false,
): readonly PestanaDeStock[] {
  return (
    [
      { clave: "existencias", texto: texto({}, "stock.pantalla.existencias") },
      { clave: "movimientos", texto: texto({}, "stock.pantalla.movimientos") },
      { clave: "conteo", texto: texto({}, "stock.pantalla.conteo") },
      { clave: "depositos", texto: texto({}, "stock.pantalla.depositos") },
      { clave: "lotes", texto: texto({}, "stock.lotes.pantalla") },
      { clave: "valorizado", texto: texto({}, "stock.valorizado.pantalla") },
      { clave: "diferencias", texto: texto({}, "stock.observada.pantalla") },
      { clave: "excepciones", texto: texto({}, "stock.excepciones.pantalla") },
      { clave: "sinDescontar", texto: texto({}, "stock.sin_descontar.pantalla") },
    ] as const
  )
    .filter((p) => (PESTANAS_CONSTRUIDAS as readonly string[]).includes(p.clave))
    .filter((p) => (p.clave !== "valorizado" && p.clave !== "diferencias") || conValorizado)
    .map((p) => ({
      href: RUTAS_DE_STOCK[p.clave],
      texto: p.texto,
      actual: p.clave === actual,
    }));
}
