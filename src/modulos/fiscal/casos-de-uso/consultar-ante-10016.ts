import type { EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ResultadoDeAutorizacionArca } from "../dominio/estados-de-comprobante";
import type { ComprobanteGuardado } from "../persistencia/repositorio-de-comprobantes";
import type { ContextoDeSistema } from "./contrato";
import {
  opcionesDe,
  type DependenciasDeFacturacion,
  type TxDeFacturacion,
} from "./contrato-de-facturacion";
import type { ErrorDeEmision, PuntoDeVentaParaEmision } from "./emision-electronica";
import { cerrarEnTx, type ErrorPropioAlCerrar } from "./numeracion-en-tx";
import {
  autorizarElPropioEnTx,
  consultarLosIntentados,
  guardarLasConsultas,
  losPropios,
  numerosDelComprobante,
  type NumeroConsultado,
} from "./resincronizar-registrando";

/**
 * Un rechazo 10016 (número fuera de secuencia) puede ser nuestro propio envío anterior, que ARCA procesó tarde (dueño, 29/12/2026: «consultar ante el 10016»; manual WSFEv1, «Operatoria con errores
 * de comunicación»). Antes de darlo por rechazado (lo que libera la venta para facturarla de nuevo) se pregunta por ESE número: si es nuestro, se registra su CAE; si es de otro, sigue como
 * siempre. Sin respuesta no se decide nada.
 */
export async function consultarElRechazado(
  dependencias: DependenciasDeFacturacion,
  contexto: ContextoDeSistema,
  comprobante: ComprobanteGuardado,
  puntoDeVenta: PuntoDeVentaParaEmision,
  numero: bigint,
): Promise<Resultado<readonly NumeroConsultado[], ErrorDeEmision>> {
  const { transacciones, emision, reloj } = dependencias;
  const lectura = await transacciones.ejecutar({ contexto, soloLectura: true }, async (tx) =>
    ok(await numerosDelComprobante(tx, contexto, comprobante)),
  );
  if (!lectura.ok) throw new Error("la lectura de los intentos no puede fallar");
  const fecha = comprobante.fechaEmision;
  if (fecha === null) throw new Error("un comprobante enviado sin fecha");
  // Las fechas de todos los envíos con ese número; la de este, aunque su intento no se haya podido guardar.
  const deAntes = lectura.valor.find((i) => i.numero === numero);
  return consultarLosIntentados(
    emision.para(contexto.empresaId, comprobante.emisorId, comprobante.ambiente),
    puntoDeVenta,
    comprobante.tipo,
    [{ comprobante, numero, fechas: [fecha, ...(deAntes?.fechas ?? [])] }],
    opcionesDe(dependencias).tiempos,
    () => reloj.ahora(),
  );
}

/**
 * Dentro de la transacción que cierra: guarda la consulta y, si el número es de este comprobante (y ningún otro nuestro lo tiene), lo autoriza con la fecha y el CAE de ARCA. `false`: no es
 * nuestro, se cierra como rechazo.
 */
export async function registrarSiEraNuestroEnTx(
  tx: TxDeFacturacion,
  contexto: ContextoDeSistema,
  actual: ComprobanteGuardado,
  solicitud: Parameters<typeof cerrarEnTx>[2]["solicitud"],
  consultados: readonly NumeroConsultado[],
): Promise<Resultado<boolean, ErrorPropioAlCerrar | EmpresaNoOpera | "VERSION_DESACTUALIZADA">> {
  await guardarLasConsultas(tx, contexto.empresaId, consultados);
  const [propio] = await losPropios(tx, contexto.empresaId, consultados);
  if (propio === undefined) return ok(false);
  const { numero } = propio;
  const autorizado: ResultadoDeAutorizacionArca = {
    tipo: "AUTORIZADO",
    codigo: propio.propio.codigo,
    vence: propio.propio.vence,
    fecha: propio.propio.datos.fecha,
    observaciones: [],
  };
  const serie = await cerrarEnTx(tx, contexto, {
    puntoDeVentaId: actual.puntoDeVentaId,
    tipo: actual.tipo,
    ambiente: actual.ambiente,
    solicitud,
    numero,
    resultado: autorizado,
  });
  if (!serie.ok) return serie;
  // La fecha que vale es la que ARCA tiene: se vuelve a `PENDIENTE` y se registra con esa.
  const pendiente = await tx.comprobantes.transicionar(
    contexto.empresaId,
    actual.id,
    actual.version,
    { a: "PENDIENTE" },
  );
  if (pendiente === null) return err("VERSION_DESACTUALIZADA");
  const registrado = await autorizarElPropioEnTx(tx, contexto, pendiente, numero, propio.propio);
  return registrado.ok ? ok(true) : registrado;
}
