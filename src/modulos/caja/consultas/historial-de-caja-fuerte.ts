import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ClaseDeCajaFuerte } from "../estados";
import {
  MAXIMO_DE_UNA_PAGINA,
  alcanceParaMirar,
  exigirPermisoDeConsulta,
  sucursalElegida,
  type ErrorDeConsulta,
} from "./comun";
import type { DependenciasDeConsultasDeCaja } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

export type EntradaDeHistorialDeCajaFuerte = Readonly<{
  cajaFuerteId: string;
  /** El último visto (`registradoEn` ISO UTC): de dónde sigue la página siguiente. `null` o ausente: desde el más nuevo. */
  antesDe?: Readonly<{ registradoEn: string; id: string }> | null;
}>;

export type FilaDeHistorialDeCajaFuerte = Readonly<{
  id: string;
  clase: ClaseDeCajaFuerte;
  /** Con signo: entra > 0, sale < 0. */
  importe: ImporteJson;
  /** El saldo que dejó ese movimiento. */
  saldo: ImporteJson;
  contado: ImporteJson | null;
  motivo: string | null;
  registradoEn: string;
  registradoPor: string;
  anulado: boolean;
  /** Un traspaso sin anular cuya sesión de caja sigue abierta. Lo calcula el servidor: la pantalla no decide. */
  anulable: boolean;
}>;

export type HistorialDeCajaFuerte = Readonly<{
  nombre: string;
  filas: readonly FilaDeHistorialDeCajaFuerte[];
  siguiente: Readonly<{ registradoEn: string; id: string }> | null;
}>;

export type ErrorAlVerElHistorialDeCajaFuerte =
  ErrorDeConsulta | "CAJA_FUERTE_NO_ENCONTRADA" | "CURSOR_INVALIDO" | ErrorDePersistencia;

/**
 * El historial de una caja fuerte (E1b-2), de a `MAXIMO_DE_UNA_PAGINA`, del más nuevo al más viejo. Pide `caja_fuerte.ver`; la sucursal sale de la fuerte (nunca de la pantalla) y tiene que ser del alcance
 * de quien mira. Una fuerte de otra empresa es como una que no existe. Solo lectura.
 */
export function armarHistorialDeCajaFuerte({
  transacciones,
  reglas,
}: DependenciasDeConsultasDeCaja) {
  return async function historialDeCajaFuerte(
    contexto: ContextoOperativo,
    entrada: EntradaDeHistorialDeCajaFuerte,
  ): Promise<Resultado<HistorialDeCajaFuerte, ErrorAlVerElHistorialDeCajaFuerte>> {
    return transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<
          HistorialDeCajaFuerte,
          ErrorDeConsulta | "CAJA_FUERTE_NO_ENCONTRADA" | "CURSOR_INVALIDO"
        >
      > => {
        const permiso = await exigirPermisoDeConsulta(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_CONSULTAS.historialDeCajaFuerte.accion,
        );
        if (!permiso.ok) return permiso;
        const fuerte = await tx.cajasFuertes.obtener(contexto.empresaId, entrada.cajaFuerteId);
        if (fuerte === null) return err("CAJA_FUERTE_NO_ENCONTRADA");
        const sucursal = sucursalElegida(await alcanceParaMirar(tx, contexto), fuerte.sucursalId);
        if (!sucursal.ok) return sucursal;
        let antesDe: { registradoEn: Date; id: string } | null = null;
        if (entrada.antesDe != null) {
          const registradoEn = new Date(entrada.antesDe.registradoEn);
          if (Number.isNaN(registradoEn.getTime()) || !esUuidCanonico(entrada.antesDe.id)) {
            return err("CURSOR_INVALIDO");
          }
          antesDe = { registradoEn, id: entrada.antesDe.id };
        }
        const leidas = await tx.cajasFuertes.historial(
          contexto.empresaId,
          fuerte.id,
          antesDe,
          MAXIMO_DE_UNA_PAGINA + 1,
        );
        const pagina = leidas.slice(0, MAXIMO_DE_UNA_PAGINA);
        const ultima = pagina.at(-1);
        return ok({
          nombre: fuerte.nombre,
          filas: pagina.map((m) => ({
            id: m.id,
            clase: m.clase,
            importe: importeAJson(m.importe),
            saldo: importeAJson(m.saldo),
            contado: m.contado === null ? null : importeAJson(m.contado),
            motivo: m.motivo,
            registradoEn: m.registradoEn.toISOString(),
            registradoPor: m.registradoPor,
            anulado: m.anulado,
            anulable:
              (m.clase === "DESDE_LA_CAJA" || m.clase === "HACIA_LA_CAJA") &&
              !m.anulado &&
              m.sesionAbierta,
          })),
          siguiente:
            leidas.length > pagina.length && ultima !== undefined
              ? { registradoEn: ultima.registradoEn.toISOString(), id: ultima.id }
              : null,
        });
      },
    );
  };
}
