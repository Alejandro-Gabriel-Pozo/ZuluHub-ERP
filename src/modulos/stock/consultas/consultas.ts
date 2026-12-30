import type { DependenciasDeConsultasDeStock } from "../casos-de-uso/contrato";
import { crearLector } from "./comun";
import { armarConsultasDeArticulos } from "./articulos";
import { armarConsultasDeComposiciones } from "./composiciones";
import { armarConsultasDeCoberturaDeConsumo } from "./cobertura-de-consumo";
import { armarConsultasDeConteos } from "./conteos";
import { armarConsultasDeCostos } from "./costos";
import { armarConsultasDeDepositos } from "./depositos";
import { armarConsultaDeDiferenciaObservada } from "./diferencia-observada";
import { armarConsultasDeExcepcionesDeNegativo } from "./excepciones-de-negativo";
import { armarConsultasDeExistencias } from "./existencias";
import { armarConsultasDePendientes } from "./pendientes";
import { armarConsultasDeLibro } from "./libro";
import { armarConsultasDelLibroDelDeposito } from "./libro-del-deposito";
import { armarConsultasDeLotes } from "./lotes";
import { armarConsultasDeRecetas } from "./recetas";
import { armarConsultasDeRecetasParaPantalla } from "./recetas-para-pantalla";
import { armarConsultaDeRecetaDeSucursal } from "./receta-de-sucursal";

/**
 * Las consultas por pantalla de stock (ADR-005): solo lectura (`read committed`), cada una pide su acción al guard dentro de su transacción.
 * Un depósito, artículo o movimiento de otra empresa es indistinguible de uno que no existe (la RLS). Cada tramo suma las suyas acá.
 */
export function crearConsultasDeStock(d: DependenciasDeConsultasDeStock) {
  const leer = crearLector(d);
  return {
    // depósitos (E5-T4)
    ...armarConsultasDeDepositos(leer),
    // existencias, libro y verificación de saldos (E5-T5)
    ...armarConsultasDeExistencias(leer),
    ...armarConsultasDeLibro(leer),
    ...armarConsultasDelLibroDelDeposito(leer),
    // conteo físico (E5-T6)
    ...armarConsultasDeConteos(leer, d.reglas),
    // el tilde «Se controla el stock» de la ficha del producto
    ...armarConsultasDeArticulos(leer),
    // composiciones (E5-T7)
    ...armarConsultasDeComposiciones(leer),
    // ficha de receta con costo, comparar versiones, ficha de cocina (E6-T6)
    ...armarConsultasDeRecetas(leer, d.reglas),
    // la pantalla de Recetas: lista, receta con última versión, ingredientes y vista previa (B1 a B4)
    ...armarConsultasDeRecetasParaPantalla(leer, d.reglas),
    // la receta tal como rige en una sucursal (receta propia por sucursal)
    ...armarConsultaDeRecetaDeSucursal(leer, d.reglas),
    // lotes, vencimientos y trazabilidad (E6-T7)
    ...armarConsultasDeLotes(leer, d.reglas),
    // costos (E5-T10)
    ...armarConsultasDeCostos(leer),
    // la diferencia observada por ingrediente y período (PR-STK-OBS)
    ...armarConsultaDeDiferenciaObservada(leer),
    // las excepciones de existencia negativa: el reporte del día y el aviso del cierre (DEC-STK-025)
    ...armarConsultasDeExcepcionesDeNegativo(leer),
    // lo vendido que no se descontó (DEC-STK-030)
    ...armarConsultasDePendientes(leer),
    // los avisos de insumos sin artículo ni receta, al cargar una opción y al vender (DEC-STK-026)
    ...armarConsultasDeCoberturaDeConsumo(leer),
  };
}

export type ConsultasDeStock = ReturnType<typeof crearConsultasDeStock>;
