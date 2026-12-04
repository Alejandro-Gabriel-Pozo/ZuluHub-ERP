import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de «Gastos» ya resueltos (Compras GS-2): la lista, la ficha y «Nuevo gasto». Los de la factura (comprobante, tipo, fechas, IVA, percepciones, totales, CUIT) salen de `textosDeNuevaCompra()`: una regla, un
 * lugar. Acá solo los propios del gasto (inventario de textos §6 del diseño, DEC-COM-028; «Agregar rubro» y el motivo de la suma de porcentajes esperan el OK del orquestador, DEC-COM-029) y los ya aprobados que
 * se reutilizan de otras pantallas (`caja.campo.sucursal`, `caja.estado.anulado`, `catalogo.accion.guardar`). Lo que no tiene texto aprobado NO se escribe acá.
 */
export type TextosDeGastos = Readonly<{
  titulo: string;
  nuevo: string;
  rubro: string;
  porcentaje: string;
  sinSucursal: string;
  periodo: string;
  aPagar: string;
  avisoRepetido: string;
  agregarRubro: string;
  sucursal: string;
  anulado: string;
  guardar: string;
  enviando: string;
  reintentar: string;
  sinResultados: string;
  paginaSiguiente: string;
}>;

export function textosDeGastos(): TextosDeGastos {
  return {
    titulo: texto({}, "compras.gasto.titulo_lista"),
    nuevo: texto({}, "compras.gasto.nuevo"),
    rubro: texto({}, "compras.gasto.rubro"),
    porcentaje: texto({}, "compras.gasto.porcentaje"),
    sinSucursal: texto({}, "compras.gasto.sin_sucursal"),
    periodo: texto({}, "compras.gasto.periodo"),
    aPagar: texto({}, "compras.gasto.a_pagar"),
    avisoRepetido: texto({}, "compras.gasto.aviso_repetido"),
    agregarRubro: texto({}, "compras.gasto.agregar_rubro"),
    sucursal: texto({}, "caja.campo.sucursal"),
    anulado: texto({}, "caja.estado.anulado"),
    guardar: texto({}, "catalogo.accion.guardar"),
    enviando: texto({}, "conexion.enviando"),
    reintentar: texto({}, "estado.reintentar"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
  };
}
