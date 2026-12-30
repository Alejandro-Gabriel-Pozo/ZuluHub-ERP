import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { esPropioDeHoy } from "../propio-de-hoy";
import type { TipoDeMedio } from "../estados";
import { exigirPermisoDeConsulta, sesionParaMirar, type ErrorDeConsultaDeSesion } from "./comun";
import type { DependenciasDeConsultasDeCaja } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/** Tope de ingresos por pedido: una sesión tiene unos pocos; si hubiera más, `hayMas`. */
export const MAXIMO_DE_INGRESOS_POR_PEDIDO = 100;

export type IngresoVisto = Readonly<{
  id: string;
  importe: ImporteJson;
  concepto: string | null;
  /** Quién pagó; `null`: «sin identificar». */
  quienPago: string | null;
  anulado: boolean;
  /** Lo cargó hoy quien está mirando: puede anularlo aunque sea efectivo y no pueda devolver (DEC-CAJ-160). El servidor decide igual al enviar. */
  propioDeHoy: boolean;
  /** Es el cobro de una estadía: se anula o devuelve desde Reservas, no desde esta lista. */
  deReserva: boolean;
  /** Está en la cuenta de un cliente: se anula desde Cuenta corriente, no desde esta lista. */
  deCuentaCorriente: boolean;
  /** Lo devuelto hasta ahora; cero si nada. */
  devuelto: ImporteJson;
  medios: readonly Readonly<{
    medioTipo: TipoDeMedio;
    medioNombre: string | null;
    cuentaNombre: string | null;
  }>[];
}>;

export type IngresosDeLaSesion = Readonly<{ ingresos: readonly IngresoVisto[]; hayMas: boolean }>;

export type ErrorAlVerLosIngresos = ErrorDeConsultaDeSesion | ErrorDePersistencia;

/**
 * Los ingresos de dinero de una sesión, del más reciente al más antiguo, para poder anularlos después de haber salido de la pantalla. `cajas.ver`, `read committed`, alcance de la sucursal. Quién puede
 * anular cada uno lo decide el caso de uso al enviar: acá no se calcula.
 */
export function armarIngresosDeLaSesion({ transacciones, reglas }: DependenciasDeConsultasDeCaja) {
  return async function ingresosDeLaSesion(
    contexto: ContextoOperativo,
    entrada: Readonly<{ sesionId: string }>,
  ): Promise<Resultado<IngresosDeLaSesion, ErrorAlVerLosIngresos>> {
    return transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<Resultado<IngresosDeLaSesion, ErrorDeConsultaDeSesion>> => {
        const permiso = await exigirPermisoDeConsulta(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_CONSULTAS.ingresosDeLaSesion.accion,
        );
        if (!permiso.ok) return permiso;
        const sesion = await sesionParaMirar(tx, contexto, entrada.sesionId);
        if (!sesion.ok) return sesion;
        // Una fila de más: si vuelve, hay más de las que se devuelven.
        const filas = await tx.movimientosDeDinero.ingresosDeLaSesion(
          contexto.empresaId,
          sesion.valor.id,
          MAXIMO_DE_INGRESOS_POR_PEDIDO + 1,
        );
        const deReserva = await tx.ingresosDeReserva(
          contexto.empresaId,
          filas.map((i) => i.id),
        );
        if (tx.ingresosConAsientoVigente === undefined) {
          throw new Error("invariante rota: falta el puerto ingresosConAsientoVigente");
        }
        const enCuenta = await tx.ingresosConAsientoVigente(
          contexto.empresaId,
          filas.map((i) => i.id),
        );
        return ok({
          ingresos: filas.slice(0, MAXIMO_DE_INGRESOS_POR_PEDIDO).map((i) => ({
            id: i.id,
            importe: importeAJson(i.importe),
            concepto: i.concepto,
            quienPago: i.terceroNombre,
            anulado: i.anulado,
            propioDeHoy: esPropioDeHoy(
              { por: i.registradoPor, en: i.registradoEn },
              contexto.personaId,
              contexto.ahora,
              sesion.valor,
            ),
            devuelto: importeAJson(i.devuelto),
            medios: i.medios,
            deReserva: deReserva.has(i.id),
            deCuentaCorriente: enCuenta.has(i.id),
          })),
          hayMas: filas.length > MAXIMO_DE_INGRESOS_POR_PEDIDO,
        });
      },
    );
  };
}
