import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeCero,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { ConQueSePago, OrigenDevoluble } from "../persistencia/esquema";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cobradoPorMedioDeLosCobros, restoDeLaCobranza } from "../cobrar/resto-de-la-cobranza";
import { alcanceParaMirar, exigirPermisoDeConsulta } from "./comun";
import type { DependenciasDeConsultasDeCaja } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/**
 * El origen que se devuelve hoy: la cobranza de un ticket de ventas. Una consulta no importa el dominio (ADR-005), así que la lista cerrada de `ORIGENES_DEVOLUBLES` no se lee
 * acá: el tipo `OrigenDevoluble` (el mismo de la lista) obliga a que este literal siga siendo uno de sus miembros, y si la lista cambia deja de compilar.
 */
const ORIGEN_DE_LA_COBRANZA: OrigenDevoluble = "ventas.cobranza_de_ticket";

export type EntradaDeCobrosDevolublesDeUnOrigen = Readonly<{ cobranzaId: string }>;

export type CobradoPorMedio = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** Lo cobrado por ese par (medio, cuenta) VIGENTE: con las correcciones de medio ya aplicadas. */
  importe: ImporteJson;
}>;

/** Un pedido de devolución de la cobranza (sus líneas agrupadas por `devolucionId`): lo que se devolvió, quién y cuándo, y si ya se anuló (todas sus líneas o ninguna). */
export type DevolucionDeUnOrigen = Readonly<{
  devolucionId: string;
  importe: ImporteJson;
  motivo: string | null;
  registradoEn: string;
  registradoPor: string;
  anulada: boolean;
  /** Por qué medio y cuenta salió la plata, una entrada por línea del pedido (el par no se repite). */
  porMedio: readonly CobradoPorMedio[];
}>;

/** Lo que se devolvería al anular el ticket por cada par (medio, cuenta): lo cobrado menos lo devuelto vigente de ese par (VFCP-9). */
export type RestoPorMedio = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: ImporteJson;
}>;

/**
 * DEC-CAJ-124: con qué se pagó un cobro por QR. Solo aparecen los cobros que ELIGIERON una opción Y cuyo medio VIGENTE (tras las correcciones de medio) sigue siendo QR: si el medio se corrigió a otro, la selección
 * guardada no se muestra (no hay un efectivo «pagado con débito»). Lista cerrada: la de `con-que-se-pago.ts` (una consulta no importa el dominio, ADR-005; el tipo `ConQueSePago` obliga a seguirla).
 */
export type ConQueSePagoDeUnCobro = Readonly<{
  cobroId: string;
  medioDePagoId: string;
  importe: ImporteJson;
  conQueSePago: ConQueSePago;
}>;

export type CobrosDevolublesDeUnOrigen = Readonly<{
  /** Las devoluciones ya hechas, de la más reciente a la más antigua (las anuladas también: se ven como anuladas, no se borran). */
  devoluciones: readonly DevolucionDeUnOrigen[];
  cobradoPorMedio: readonly CobradoPorMedio[];
  yaDevuelto: ImporteJson;
  quedaPorDevolver: ImporteJson;
  /**
   * El resto por par que devolvería anular el ticket (VFCP-9), calculado con la MISMA regla que la devolución (`restoDeLaCobranza`); `null` si no se puede calcular sin ambigüedad (una
   * devolución previa por un medio con que no se cobró, un resto negativo o una suma que no cierra: anular falla cerrado y la pantalla no muestra una lista).
   */
  restoPorMedio: readonly RestoPorMedio[] | null;
  /** DEC-CAJ-124: con qué se pagó cada cobro por QR que lo eligió (en el orden de los cobros). */
  conQueSePago: readonly ConQueSePagoDeUnCobro[];
  /** TODOS los medios con que se cobró el cobranza (no solo el principal): la pantalla y la marca de «medio distinto» comparan contra esta lista. */
  mediosCobrados: readonly string[];
}>;

export type ErrorAlConsultarCobrosDevolubles =
  MotivoDeRechazo | ErrorDeAlcance | "COBRANZA_NO_ENCONTRADA" | ErrorDePersistencia;

/**
 * Lo que se cobró de una cobranza de ticket, por medio y cuenta, y cuánto queda por devolver (DM-2; la pantalla de devolver lo usa en DM-4). Pide `cajas.ver` al guard dentro de
 * su transacción (`read committed`, solo lectura). Una cobranza sin cobros de la empresa no existe (la de otra empresa tampoco: `COBRANZA_NO_ENCONTRADA`); una de otra sucursal
 * fuera del alcance de quien mira, `SUCURSAL_FUERA_DE_ALCANCE`. El medio de cada cobro es el VIGENTE tras las correcciones de medio. El tope es el de la base (`quedaPorDevolver`).
 */
export function armarCobrosDevolublesDeUnOrigen({
  transacciones,
  reglas,
}: DependenciasDeConsultasDeCaja) {
  return async function cobrosDevolublesDeUnOrigen(
    contexto: ContextoOperativo,
    entrada: EntradaDeCobrosDevolublesDeUnOrigen,
  ): Promise<Resultado<CobrosDevolublesDeUnOrigen, ErrorAlConsultarCobrosDevolubles>> {
    return transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<
          CobrosDevolublesDeUnOrigen,
          MotivoDeRechazo | ErrorDeAlcance | "COBRANZA_NO_ENCONTRADA"
        >
      > => {
        const permiso = await exigirPermisoDeConsulta(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_CONSULTAS.cobrosDevolublesDeUnOrigen.accion,
        );
        if (!permiso.ok) return permiso;
        if (!esUuidCanonico(entrada.cobranzaId)) return err("COBRANZA_NO_ENCONTRADA");
        const { empresaId } = contexto;
        const cobros = await tx.cobros.deOrigen(empresaId, {
          tipo: ORIGEN_DE_LA_COBRANZA,
          id: entrada.cobranzaId,
        });
        if (cobros.length === 0) return err("COBRANZA_NO_ENCONTRADA");
        // La sucursal sale de la sesión de cada cobro, nunca de un dato de la pantalla: todas tienen que estar en el alcance de quien mira.
        const alcance = await alcanceParaMirar(tx, contexto);
        for (const sesionId of new Set(cobros.map((c) => c.sesionId))) {
          const sesion = await tx.sesiones.obtener(empresaId, sesionId);
          if (sesion === null) throw new Error("invariante rota: un cobro sin su sesión");
          const dentro = exigirSucursal(alcance, sesion.sucursalId);
          if (!dentro.ok) return dentro;
        }

        const cobradoPorMedio = cobradoPorMedioDeLosCobros(cobros).map((p) => ({
          medioDePagoId: p.medioDePagoId,
          cuentaDeCobroId: p.cuentaDeCobroId,
          importe: importeAJson(p.importe),
        }));
        const lineas = await tx.movimientosDeDinero.deDevolucionesDeOrigen(
          empresaId,
          ORIGEN_DE_LA_COBRANZA,
          entrada.cobranzaId,
        );
        const pedidos = new Map<string, (typeof lineas)[number][]>();
        for (const l of lineas) {
          const devolucionId = l.devuelveOrigen?.devolucionId;
          if (devolucionId === undefined) continue;
          pedidos.set(devolucionId, [...(pedidos.get(devolucionId) ?? []), l]);
        }
        const devoluciones: DevolucionDeUnOrigen[] = [...pedidos.entries()]
          .map(([devolucionId, ls]) => {
            const primera = ls[0];
            if (primera === undefined) throw new Error("invariante rota: pedido sin líneas");
            return {
              devolucionId,
              importe: importeAJson(ls.reduce((a, l) => sumar(a, l.importe), importeCero(ARS))),
              motivo: primera.motivo,
              registradoEn: primera.registradoEn.toISOString(),
              registradoPor: primera.registradoPor,
              anulada: ls.every((l) => l.anulada),
              porMedio: ls.map((l) => ({
                medioDePagoId: l.medioDePagoId,
                cuentaDeCobroId: l.cuentaDeCobroId,
                importe: importeAJson(l.importe),
              })),
            };
          })
          // La más reciente primero; con el mismo instante, por id: el orden no depende de cómo la base devuelva las filas.
          .sort(
            (a, b) =>
              b.registradoEn.localeCompare(a.registradoEn) ||
              a.devolucionId.localeCompare(b.devolucionId),
          );
        const resto = await restoDeLaCobranza(tx, empresaId, entrada.cobranzaId, cobros);
        return ok({
          devoluciones,
          cobradoPorMedio,
          restoPorMedio: resto.ok
            ? resto.valor.lineas.map((l) => ({
                medioDePagoId: l.medioDePagoId,
                cuentaDeCobroId: l.cuentaDeCobroId,
                importe: importeAJson(l.importe),
              }))
            : null,
          yaDevuelto: importeAJson(
            await tx.movimientosDeDinero.devueltoDeOrigen(
              empresaId,
              ORIGEN_DE_LA_COBRANZA,
              entrada.cobranzaId,
            ),
          ),
          quedaPorDevolver: importeAJson(
            await tx.movimientosDeDinero.devolvibleDeOrigen(
              empresaId,
              ORIGEN_DE_LA_COBRANZA,
              entrada.cobranzaId,
            ),
          ),
          conQueSePago: cobros.flatMap((c) => {
            const vigente = c.correcciones[c.correcciones.length - 1];
            const tipoVigente = vigente === undefined ? c.medioTipo : vigente.medioDespuesTipo;
            if (c.conQueSePago === null || tipoVigente !== "QR") return [];
            return [
              {
                cobroId: c.cobroId,
                medioDePagoId: vigente === undefined ? c.medioDePagoId : vigente.medioDespuesId,
                importe: importeAJson(c.importe),
                conQueSePago: c.conQueSePago,
              },
            ];
          }),
          mediosCobrados: [...new Set(cobradoPorMedio.map((p) => p.medioDePagoId))],
        });
      },
    );
  };
}
