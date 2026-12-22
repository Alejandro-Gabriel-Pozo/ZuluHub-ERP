import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { instanteIsoEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import type { TxDeClientes } from "../../clientes/publico";
import {
  cargosAbiertosDeLasPartes,
  type Sentido,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import type {
  ApoyoDeLaCompensacion,
  DocumentoDeUnCargo,
} from "../casos-de-uso/puertos-de-compensacion";
import type { RepositorioDeCompensaciones } from "../persistencia/repositorio-de-compensaciones";
import type { RepositorioDeCuentasDeClientes } from "../persistencia/repositorio-de-cuentas";
import { datosDeLosClientes } from "./datos-de-clientes";
import { DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION } from "../casos-de-uso/declaraciones-de-compensacion";

/** Lo que recibe el trabajo de la hoja de compensar: solo lecturas y la carga de autorización; por tipos, una consulta no escribe. */
export type TxDeHojaDeCompensacion = Readonly<{
  cuentasDeClientes: Pick<RepositorioDeCuentasDeClientes, "obtenerPorParte">;
  saldos: TxDeSaldos["saldos"];
  asientos: TxDeSaldos["asientos"];
  partes: TxDeClientes["partes"];
  compensaciones: Pick<RepositorioDeCompensaciones, "delaParte">;
  autorizacion: CargaDeAutorizacion;
}>;

export type DependenciasDeHojaDeCompensacion = Readonly<{
  transacciones: Transacciones<TxDeHojaDeCompensacion>;
  reglas: ReglasDeEmpresa;
  /** El número de la factura o del ticket detrás de cada cargo: lo arma la composición. Sin él, los cargos salen sin documento. */
  apoyo?: ApoyoDeLaCompensacion<TxDeHojaDeCompensacion> | undefined;
}>;

export type EntradaDeLaHojaDeCompensacion = Readonly<{ parteId: string }>;

export type CargoDeLaHoja = Readonly<{
  cargoId: string;
  fechaDeNegocio: string;
  venceEl: string | null;
  vencida: boolean;
  pendiente: ImporteJson;
  documento: DocumentoDeUnCargo | null;
}>;

export type CompensacionDeLaHoja = Readonly<{
  /** El id con que se compensó (la clave del pedido): con él se anula. */
  compensacionId: string;
  /** El día en Argentina (`AAAA-MM-DD`). */
  fecha: string;
  importe: ImporteJson;
  referencia: string | null;
  anulada: boolean;
}>;

export type HojaDeLaCompensacion = Readonly<{
  parte: Readonly<{ id: string; nombre: string | null }>;
  /** Lo que la parte le debe a la empresa (facturas emitidas y ventas a cuenta abiertas). */
  aCobrar: readonly CargoDeLaHoja[];
  /** Lo que la empresa le debe a la parte (facturas de compra abiertas). */
  aPagar: readonly CargoDeLaHoja[];
  /** Las compensaciones ya hechas, las más nuevas primero (las que tocan una sucursal fuera del alcance no figuran). */
  compensaciones: readonly CompensacionDeLaHoja[];
}>;

export type ErrorAlVerLaHojaDeCompensacion =
  "CUENTA_NO_ENCONTRADA" | "DEUDA_FUERA_DE_ALCANCE" | "FECHA_INVALIDA" | MotivoDeRechazo;

/** Cuántas compensaciones se muestran. */
export const COMPENSACIONES_MAXIMAS_EN_LA_HOJA = 50;

/**
 * La hoja de «Compensar cuentas» de UN cliente que también es proveedor (D; DEC-CCL-023): sus facturas abiertas de los dos lados, cada una con su número, y las compensaciones ya hechas. Exige
 * `cuenta_corriente.ver` (el mismo permiso del estado de cuenta: el número de la factura no pide otro) y lee TODO en una sola transacción de solo lectura `serializable`. Una parte sin ficha o de otra
 * empresa es `CUENTA_NO_ENCONTRADA` (sin oráculo de existencia). El alcance de sucursal se valida acá, no en la pantalla: si alguna factura abierta es de una sucursal fuera del alcance, la hoja entera es
 * `DEUDA_FUERA_DE_ALCANCE` (no se puede decidir qué compensar sin ver toda la deuda, como al repartir una cobranza); las compensaciones fuera del alcance simplemente no figuran.
 */
export function armarHojaDeLaCompensacion(dependencias: DependenciasDeHojaDeCompensacion) {
  const { transacciones, reglas } = dependencias;
  return async function hojaDeLaCompensacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeLaHojaDeCompensacion,
  ): Promise<
    Resultado<HojaDeLaCompensacion, ErrorAlVerLaHojaDeCompensacion | ErrorDePersistencia>
  > {
    const hoy = hoyEnArgentina(contexto.ahora);
    if (!hoy.ok) return err("FECHA_INVALIDA");
    return transacciones.ejecutar(
      { contexto, aislamiento: "serializable", soloLectura: true },
      async (tx): Promise<Resultado<HojaDeLaCompensacion, ErrorAlVerLaHojaDeCompensacion>> => {
        const permiso = await exigirAccion(
          reglas,
          DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION.hojaDeLaCompensacion.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const empresa = contexto.empresaId;
        const cuenta = await tx.cuentasDeClientes.obtenerPorParte(empresa, entrada.parteId);
        if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
        const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
        const dentroDelAlcance = async (asientoId: string): Promise<boolean> => {
          for (const r of await tx.asientos.distribucionDe(empresa, asientoId)) {
            if (
              r.centroDeCosto !== null &&
              !exigirSucursal(alcance, sucursalId(r.centroDeCosto)).ok
            ) {
              return false;
            }
          }
          return true;
        };

        const lados: Record<Sentido, CargoDeLaHoja[]> = { A_COBRAR: [], A_PAGAR: [] };
        const aNombrar: { asientoId: string; origenTipo: string; origenId: string }[] = [];
        for (const sentido of ["A_COBRAR", "A_PAGAR"] as const) {
          const abiertos = await cargosAbiertosDeLasPartes(
            tx,
            contexto,
            [cuenta.parteId],
            sentido,
            hoy.valor,
          );
          for (const c of abiertos) {
            if (!(await dentroDelAlcance(c.asientoId))) return err("DEUDA_FUERA_DE_ALCANCE");
            aNombrar.push({
              asientoId: c.asientoId,
              origenTipo: c.origenTipo,
              origenId: c.origenId,
            });
            lados[sentido].push({
              cargoId: c.asientoId,
              fechaDeNegocio: c.fechaNegocio,
              venceEl: c.venceEl,
              vencida: c.vencida,
              pendiente: importeAJson(c.pendiente),
              documento: null,
            });
          }
        }
        const documentos =
          dependencias.apoyo === undefined || aNombrar.length === 0
            ? new Map<string, DocumentoDeUnCargo>()
            : await dependencias.apoyo.documentosDeLosCargos(tx, empresa, aNombrar);
        const conDocumento = (cargos: readonly CargoDeLaHoja[]): CargoDeLaHoja[] =>
          cargos.map((c) => ({ ...c, documento: documentos.get(c.cargoId) ?? null }));

        const hechas: CompensacionDeLaHoja[] = [];
        for (const c of await tx.compensaciones.delaParte(
          empresa,
          cuenta.parteId,
          COMPENSACIONES_MAXIMAS_EN_LA_HOJA,
        )) {
          if (!(await dentroDelAlcance(c.asientoACobrarId))) continue;
          if (!(await dentroDelAlcance(c.asientoAPagarId))) continue;
          hechas.push({
            compensacionId: c.clave,
            fecha: instanteIsoEnArgentina(c.registradaEn).slice(0, 10),
            importe: importeAJson(c.importe),
            referencia: c.referencia,
            anulada: c.anulada,
          });
        }
        const datos = await datosDeLosClientes(tx, empresa, [cuenta.parteId]);
        return ok({
          parte: { id: cuenta.parteId, nombre: datos.get(cuenta.parteId)?.nombre ?? null },
          aCobrar: conDocumento(lados.A_COBRAR),
          aPagar: conDocumento(lados.A_PAGAR),
          compensaciones: hechas,
        });
      },
    );
  };
}
