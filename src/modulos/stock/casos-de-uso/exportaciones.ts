import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, importeCero } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { exactoDeImporte, sumarExactos } from "../../../primitivas/dinero/monto-exacto";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { FILAS_MAXIMAS_DE_LA_EXPORTACION } from "../../../primitivas/planilla/filas-maximas";
import { periodoDeLaExportacionValido } from "../../../primitivas/planilla/periodo-de-exportacion";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { esUuid } from "../persistencia/filas";
import type { FilaDeMovimientoParaExportar } from "../persistencia/lecturas-para-exportar";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { alcanceDelActor, autorizar, exigirAlcanceDeSucursal } from "./comun";
import type { DependenciasDeStock } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeStock } from "./errores";
import { valorDelPar } from "./valor-del-par";

/**
 * Lo que stock entrega para bajar a Excel: las existencias valorizadas de hoy y los movimientos de un período, de UNA sucursal (nunca todas). SOLO LECTURA: lee dentro de UNA
 * transacción `serializable` (una foto: un movimiento que entra a mitad no deja un archivo que mezcla antes y después) y deja en esa misma transacción el registro de auditoría
 * (quién, cuándo, qué sucursal o período y cuántas filas, SIN los datos). Si la auditoría falla, no sale nada. Por encima de `FILAS_MAXIMAS_DE_LA_EXPORTACION` rechaza el pedido
 * entero: nunca un archivo cortado. El archivo se arma DESPUÉS, fuera de la transacción.
 */
export type EntradaDeExportarExistencias = Readonly<{ sucursalId: string }>;

export type FilaDeExistenciaParaExportar = Readonly<{
  deposito: string;
  nombre: string;
  unidadId: string;
  existencia: string;
  costoUnitario: string | null;
  /** `null` si el par nunca tuvo costo: nunca cero. */
  valor: string | null;
  cantidadSinCosto: string;
}>;

export type SalidaDeExportarExistencias = Readonly<{
  moneda: "ARS";
  /** La suma de los valores ya redondeados de cada fila, igual que el total de la pantalla «Valorizado». */
  valorTotal: string;
  filas: readonly FilaDeExistenciaParaExportar[];
}>;

export type EntradaDeExportarMovimientos = Readonly<{
  sucursalId: string;
  /** Fechas de negocio `AAAA-MM-DD`, extremos incluidos, hasta 12 meses. */
  desde: string;
  hasta: string;
}>;

export type SalidaDeExportarMovimientos = Readonly<{
  desde: string;
  hasta: string;
  movimientos: readonly FilaDeMovimientoParaExportar[];
}>;

type R<S> = Resultado<S, ErrorDeStock>;

export function armarExportarExistencias(
  dependencias: DependenciasDeStock,
  /** El tope de filas; solo las pruebas lo cambian. */
  filasMaximas: number = FILAS_MAXIMAS_DE_LA_EXPORTACION,
) {
  return async function exportarExistenciasDeStock(
    contexto: ContextoOperativo,
    entrada: EntradaDeExportarExistencias,
  ): Promise<R<SalidaDeExportarExistencias>> {
    const persona = contexto.personaId;
    if (persona === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const sucursal = sucursalId(entrada.sucursalId);
    return dependencias.transacciones.ejecutar(
      { contexto, aislamiento: "serializable" },
      async (tx): Promise<R<SalidaDeExportarExistencias>> => {
        const permiso = await autorizar(
          tx,
          contexto,
          dependencias.reglas,
          accionesDeCaso(DECLARACIONES.exportarExistenciasDeStock),
        );
        if (!permiso.ok) return permiso;
        const enAlcance = await exigirAlcanceDeSucursal(tx, contexto, sucursal);
        if (!enAlcance.ok) return enAlcance;
        const empresa = contexto.empresaId;
        const filas = await tx.costosDeStock.detalleDeValorizacion(empresa, {
          alcance: [sucursal],
          limite: filasMaximas + 1,
        });
        if (filas.length > filasMaximas) return err("EXPORTACION_DE_STOCK_DEMASIADO_GRANDE");
        const depositos = new Map(
          (
            await tx.depositos.listar(empresa, {
              alcance: await alcanceDelActor(tx, contexto),
              sucursalId: sucursal,
            })
          ).map((d) => [d.id, d.nombre]),
        );
        let total = exactoDeImporte(importeCero(ARS));
        const salida = filas.map((f): FilaDeExistenciaParaExportar => {
          const deposito = depositos.get(f.depositoId);
          if (deposito === undefined) {
            throw new Error("invariante rota: una existencia en un depósito que no existe");
          }
          let valor: string | null = null;
          if (f.costoUnitario !== null && f.cantidadValorizada !== null) {
            const delPar = valorDelPar(f.costoUnitario, f.cantidadValorizada);
            total = sumarExactos(total, exactoDeImporte(delPar));
            valor = importeATexto(delPar);
          }
          return {
            deposito,
            nombre: f.nombre,
            unidadId: f.unidadId,
            existencia: f.existencia,
            costoUnitario: f.costoUnitario,
            valor,
            cantidadSinCosto: f.cantidadSinCosto,
          };
        });
        await tx.auditoria.registrar({
          empresaId: empresa,
          actorPersonaId: persona,
          accion: "EXISTENCIAS_DE_STOCK_EXPORTADAS",
          entidad: "exportacion_de_stock",
          entidadId: sucursal,
          despues: { sucursal, filas: salida.length },
        });
        return ok({
          moneda: "ARS",
          valorTotal: importeATexto(redondear(total, POLITICA_VIGENTE)),
          filas: salida,
        });
      },
    );
  };
}

export function armarExportarMovimientos(
  dependencias: DependenciasDeStock,
  /** El tope de filas; solo las pruebas lo cambian. */
  filasMaximas: number = FILAS_MAXIMAS_DE_LA_EXPORTACION,
) {
  return async function exportarMovimientosDeStock(
    contexto: ContextoOperativo,
    entrada: EntradaDeExportarMovimientos,
  ): Promise<R<SalidaDeExportarMovimientos>> {
    const persona = contexto.personaId;
    if (persona === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const sucursal = sucursalId(entrada.sucursalId);
    if (!fechaCivilDesdeTexto(entrada.desde).ok || !fechaCivilDesdeTexto(entrada.hasta).ok) {
      return err("PERIODO_DE_EXPORTACION_INVALIDO");
    }
    // Cada caso dice qué corregir (DEC-PAN-138). `AAAA-MM-DD` ya validado: el orden del texto es el del calendario.
    if (entrada.desde > entrada.hasta) return err("PERIODO_DE_EXPORTACION_AL_REVES");
    if (!periodoDeLaExportacionValido(entrada.desde, entrada.hasta)) {
      return err("PERIODO_DE_EXPORTACION_DEMASIADO_LARGO");
    }
    return dependencias.transacciones.ejecutar(
      { contexto, aislamiento: "serializable" },
      async (tx): Promise<R<SalidaDeExportarMovimientos>> => {
        const permiso = await autorizar(
          tx,
          contexto,
          dependencias.reglas,
          accionesDeCaso(DECLARACIONES.exportarMovimientosDeStock),
        );
        if (!permiso.ok) return permiso;
        const enAlcance = await exigirAlcanceDeSucursal(tx, contexto, sucursal);
        if (!enAlcance.ok) return enAlcance;
        const movimientos = await tx.exportacionDeStock.movimientosDelPeriodo(contexto.empresaId, {
          sucursalId: sucursal,
          desde: entrada.desde,
          hasta: entrada.hasta,
          limite: filasMaximas + 1,
        });
        if (movimientos.length > filasMaximas) return err("EXPORTACION_DE_STOCK_DEMASIADO_GRANDE");
        await tx.auditoria.registrar({
          empresaId: contexto.empresaId,
          actorPersonaId: persona,
          accion: "MOVIMIENTOS_DE_STOCK_EXPORTADOS",
          entidad: "exportacion_de_stock",
          entidadId: `${sucursal}|${entrada.desde}|${entrada.hasta}`,
          despues: {
            sucursal,
            desde: entrada.desde,
            hasta: entrada.hasta,
            filas: movimientos.length,
          },
        });
        return ok({ desde: entrada.desde, hasta: entrada.hasta, movimientos });
      },
    );
  };
}
