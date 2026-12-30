import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  discriminaIva,
  type CondicionDeIvaDeLaEmpresa,
  type TipoDeComprobanteDeProveedor,
} from "../dominio/comprobante";
import {
  evaluarCondicionDelPeriodo,
  fechaParaMostrarEnArgentina,
  finDelDiaEnArgentina,
  finDelMesEnArgentina,
  periodoDeImputacion,
  resolverElControl,
} from "../dominio/condicion-del-periodo";
import type { NotaPedida } from "../dominio/nota-de-credito";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

/** Con qué condición se calcula el crédito de un comprobante y qué queda registrado del control. */
export type CondicionDelCredito = Readonly<{
  /** La que recibe `calcularComprobante` (la de la fecha del comprobante); `null` en una B o C, que no discrimina IVA. */
  condicion: CondicionDeIvaDeLaEmpresa | "SIN_CONFIRMAR" | null;
  /** La factura queda marcada «Datos fiscales sin confirmar» (DEC-COM-272). */
  sinConfirmar?: true;
  /** Lo que se guarda en la fila: la condición con que se calculó el crédito (solo un comprobante A). */
  condicionALaFecha: CondicionDeIvaDeLaEmpresa | null;
  /** El motivo a guardar: solo cuando la condición a la fecha era distinta de la del período. */
  motivoDeCondicionDistinta: string | null;
  /** La condición del período, para la auditoría; `null` si no se pudo determinar o no aplica. */
  condicionDelPeriodo: CondicionDeIvaDeLaEmpresa | null;
}>;

/**
 * La regla ÚNICA del crédito fiscal por fecha y de su control (COM-03b, decisión del dueño del 05/12/2026; NV contador). La usan los tres caminos de alta de un comprobante (factura, gasto y nota): el crédito de un comprobante A se calcula con la
 * condición de la empresa a la FECHA DEL COMPROBANTE (no la de hoy) y, si esa condición es distinta de la del período donde se imputa (o la del período no se puede determinar), se exige un motivo. Corre ANTES de escribir nada: el rechazo no deja
 * rastro ni consume la clave. Una B o C no discrimina IVA: no pide condición, y un motivo que venga se rechaza (no hay diferencia que justificar). Sin condición determinable a la fecha: `CONDICION_DE_IVA_NO_DISPONIBLE` (cierra, no supone).
 * SUPUESTO (DEC-COM-137): las dos lecturas de versiones (la de la fecha y la del período) ocurren en la misma transacción SERIALIZABLE, así que ven la misma instantánea; una versión confirmada a la vez hace reintentar a una de las dos transacciones.
 */
export async function resolverLaCondicionDelCredito(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeCompras, "ivaDeLaEmpresa">,
  datos: Readonly<{
    tipo: TipoDeComprobanteDeProveedor;
    /** La fecha civil del comprobante, `AAAA-MM-DD`. */
    fecha: string;
    /** El período elegido (`AAAA-MM-01`); `null` = el mes de la fecha. */
    periodo: string | null;
    /** El motivo que trajo el pedido, ya leído; `null` si no vino. */
    motivo: string | null;
  }>,
): Promise<R<CondicionDelCredito>> {
  if (!discriminaIva(datos.tipo)) {
    if (datos.motivo !== null) return err("MOTIVO_DE_CONDICION_NO_CORRESPONDE");
    return ok({
      condicion: null,
      condicionALaFecha: null,
      motivoDeCondicionDistinta: null,
      condicionDelPeriodo: null,
    });
  }
  const aLaFecha = await dependencias.ivaDeLaEmpresa.condicionEn(
    tx,
    contexto,
    finDelDiaEnArgentina(datos.fecha),
  );
  if (aLaFecha === null) {
    const error = await errorDeCondicionNoDisponible(tx, contexto, dependencias, datos.fecha);
    if (!esFaltaDeDatosFiscales(error)) return err(error);
    // Sin datos confirmados para esa fecha se carga igual, marcada y sin crédito (DEC-COM-272). No hay condición que comparar: un motivo no corresponde.
    if (datos.motivo !== null) return err("MOTIVO_DE_CONDICION_NO_CORRESPONDE");
    return ok({
      condicion: "SIN_CONFIRMAR",
      sinConfirmar: true,
      condicionALaFecha: null,
      motivoDeCondicionDistinta: null,
      condicionDelPeriodo: null,
    });
  }
  const delPeriodo = await dependencias.ivaDeLaEmpresa.condicionEn(
    tx,
    contexto,
    finDelMesEnArgentina(periodoDeImputacion(datos.fecha, datos.periodo)),
  );
  const control = resolverElControl(evaluarCondicionDelPeriodo(aLaFecha, delPeriodo), datos.motivo);
  if (!control.ok) return control;
  return ok({
    condicion: aLaFecha,
    condicionALaFecha: aLaFecha,
    motivoDeCondicionDistinta: control.valor,
    condicionDelPeriodo: delPeriodo,
  });
}

/** La empresa no tiene datos fiscales, o la fecha es anterior a los que tiene. Las demás causas (sin emisor principal, una condición desconocida) siguen cerrando. */
const esFaltaDeDatosFiscales = (error: ErrorDeCompras): boolean =>
  error === "DATOS_FISCALES_SIN_CARGAR" ||
  (typeof error === "object" &&
    "error" in error &&
    error.error === "FECHA_ANTERIOR_A_LOS_DATOS_FISCALES");

/**
 * La condición de HOY con la que se decide el IVA que entra al costo (DEC-0324). SUPUESTO (DEC-COM-291, pendiente del dueño): sin ningún dato fiscal confirmado el IVA NO entra al costo (como un responsable
 * inscripto); si la empresa resulta monotributista o exenta, el costo se corrige a mano («Corregir»). Revertirlo: devolver `null` acá.
 */
export async function condicionParaElCosto(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeCompras, "ivaDeLaEmpresa">,
): Promise<CondicionDeIvaDeLaEmpresa | null> {
  const condicion = await dependencias.ivaDeLaEmpresa.condicion(tx, contexto);
  if (condicion !== null) return condicion;
  const vigencia = await dependencias.ivaDeLaEmpresa.vigenciaDeLosDatos(tx, contexto);
  return vigencia.tipo === "SIN_VERSIONES" ? "RESPONSABLE_INSCRIPTO" : null;
}

/** Lo que el control suma al `despues` de la auditoría: solo cuando hubo motivo (la condición a la fecha, la del período y el motivo). */
export function auditoriaDelControl(
  c: CondicionDelCredito,
): Readonly<Record<string, string | null>> {
  if (c.sinConfirmar === true) return { datosFiscales: "SIN_CONFIRMAR" };
  return c.motivoDeCondicionDistinta === null
    ? {}
    : {
        condicionALaFecha: c.condicionALaFecha,
        condicionDelPeriodo: c.condicionDelPeriodo,
        motivoDeCondicionDistinta: c.motivoDeCondicionDistinta,
      };
}

/** Las dos columnas del comprobante que guardan el control (una regla, un lugar: las usan la factura, el gasto y la nota al insertar). */
export const columnasDelControl = (c: CondicionDelCredito) => ({
  ...(c.sinConfirmar === true ? { datosFiscalesSinConfirmar: true as const } : {}),
  condicionDeIvaALaFecha: c.condicionALaFecha,
  motivoDeCondicionDistinta: c.motivoDeCondicionDistinta,
});

/** La misma regla para una nota (de crédito o de débito): su tipo, su fecha, su período y el motivo que trajo. */
export const condicionDeLaNota = (
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeCompras, "ivaDeLaEmpresa">,
  nota: NotaPedida,
) =>
  resolverLaCondicionDelCredito(tx, contexto, dependencias, {
    tipo: nota.tipo,
    fecha: nota.fecha,
    periodo: nota.periodo ?? null,
    motivo: nota.motivoDeCondicionDistinta ?? null,
  });

/**
 * Por qué no hay condición de IVA, dicho con lo que la persona puede hacer (COM-03b, decisión del dueño del 06/12/2026): la empresa NO tiene ningún dato fiscal confirmado (`DATOS_FISCALES_SIN_CARGAR`), o la fecha del comprobante es anterior a la
 * vigencia más antigua de los que tiene (`FECHA_ANTERIOR_A_LOS_DATOS_FISCALES`, con esa vigencia armada acá, por el servidor, como `dd/mm/aaaa` en hora de Argentina). Cualquier otra causa (sin emisor principal, una condición fuera de las tres) sigue
 * siendo `CONDICION_DE_IVA_NO_DISPONIBLE`. `fecha` es la del comprobante, o `null` si se pregunta por la condición de hoy.
 */
export async function errorDeCondicionNoDisponible(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeCompras, "ivaDeLaEmpresa">,
  fecha: string | null,
): Promise<ErrorDeCompras> {
  const vigencia = await dependencias.ivaDeLaEmpresa.vigenciaDeLosDatos(tx, contexto);
  if (vigencia.tipo === "SIN_VERSIONES") return "DATOS_FISCALES_SIN_CARGAR";
  if (
    vigencia.tipo === "DESDE" &&
    fecha !== null &&
    finDelDiaEnArgentina(fecha).getTime() < vigencia.desde.getTime()
  ) {
    return {
      error: "FECHA_ANTERIOR_A_LOS_DATOS_FISCALES",
      fecha: fechaParaMostrarEnArgentina(vigencia.desde),
    };
  }
  return "CONDICION_DE_IVA_NO_DISPONIBLE";
}
