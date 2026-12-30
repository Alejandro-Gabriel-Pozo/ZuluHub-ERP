import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { ImporteJson } from "../../../primitivas/dinero/importe";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import { motivoObligatorio } from "../../caja/publico";
import {
  dejarConstancia,
  ES_UUID,
  exigirLaSucursal,
  prepararCaso,
  type ErrorPrevio,
} from "./comun";
import type { TxDeReservas } from "./contrato";
import { bloquearCuentaYEstadia } from "./cuenta-en-tx";
import { DECLARACIONES_DE_COBRO } from "./declaraciones-de-cobro";
import type { ErrorDeReservas } from "./errores";
import { estaDescontado, superaLoQueSePuedeDevolver } from "../consultas/cobros-en-tx";
import { senasDeLaEstadiaEnTx } from "./facturacion-en-tx";
import type { DevolucionDeSenaParaReservas } from "./puertos-de-cobro";
import { traducirErrores } from "./traducir";

export type EntradaDeDevolverCobro = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la devolución y la clave de idempotencia. */
  id: string;
  estadiaId: string;
  cobroId: string;
  cajaId: string;
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: ImporteJson;
  motivo: string;
  /** Lo que la persona confirmó (la caja quedaría en negativo). No entra en la huella: confirmar no es otro pedido. */
  confirmaciones?: readonly string[] | undefined;
}>;

export type SalidaDeDevolverCobro = Readonly<{ cobroId: string; yaEstaba: boolean }>;

export type DependenciasDeDevolucionDeCobro<Tx extends TxDeReservas, E> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  devolucion: DevolucionDeSenaParaReservas<Tx, E>;
}>;

/** Qué se pidió, para reconocer la repetición: la misma clave con otro pedido es `CLAVE_REUTILIZADA`. */
const huellaDelPedido = (e: EntradaDeDevolverCobro, motivo: string): string =>
  huellaDeComando(
    "DEVOLUCION_DE_COBRO_DE_ESTADIA",
    [e.estadiaId.toLowerCase(), e.cobroId.toLowerCase(), e.cajaId.toLowerCase()],
    [
      [
        e.medioDePagoId.toLowerCase(),
        e.cuentaDeCobroId?.toLowerCase() ?? "",
        e.importe.monto,
        e.importe.moneda,
        motivo,
      ],
    ],
  );

/**
 * Devolver toda o parte de una seña (dueño 29/12): la plata sale de una caja abierta de la sucursal, queda asentada en la cuenta del cliente contra la seña y queda quién, cuándo y por qué, todo
 * junto o nada. El cobro no se borra. Pide `devoluciones.registrar` y `folios.ver` y la sucursal en el alcance; no pide el módulo de Cuenta corriente ni mira `cobro_de_senas`. No se devuelve una
 * seña anulada, ni una facturada, ni más de lo que queda de ella (lo imponen la base de Caja y la del libro, también con dos devoluciones a la vez). Con un comprobante vinculado en Caja, Caja la rechaza.
 */
export function armarDevolverCobroDeEstadia<Tx extends TxDeReservas, E>(
  d: DependenciasDeDevolucionDeCobro<Tx, E>,
) {
  type Fallo =
    | ErrorDeReservas
    | ErrorPrevio
    | "COBRO_CON_FACTURA_VINCULADA"
    | "COBRO_YA_DESCONTADO"
    | "SENA_DEJADA_A_FAVOR"
    | E;
  return async function devolverCobroDeEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeDevolverCobro,
  ): Promise<Resultado<SalidaDeDevolverCobro, Fallo | ErrorDePersistencia>> {
    if (![entrada.id, entrada.estadiaId, entrada.cobroId].every((v) => ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const id = entrada.id.toLowerCase();
    const cobroId = entrada.cobroId.toLowerCase();
    const motivo = motivoObligatorio(entrada.motivo);
    const declaracion = DECLARACIONES_DE_COBRO.devolverCobroDeEstadia;
    const correr = () =>
      d.transacciones.ejecutar(
        { contexto, reintentos: d.devolucion.reintentos },
        async (tx): Promise<Resultado<SalidaDeDevolverCobro, Fallo>> => {
          const previo = await prepararCaso(tx, contexto, d.reglas, declaracion.accion);
          if (!previo.ok) return previo;
          const persona = previo.valor.persona;
          for (const accion of declaracion.tambien) {
            const permiso = await exigirAccion(d.reglas, accion, () =>
              tx.autorizacion.delActor(contexto),
            );
            if (!permiso.ok) return permiso;
          }
          if (!motivo.ok) return err("MOTIVO_INVALIDO");
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return err(tomadas.error as ErrorDeReservas);
          const { estadia } = tomadas.valor;
          const alcance = await exigirLaSucursal(tx, contexto, estadia.sucursalId);
          if (!alcance.ok) return alcance;
          const huella = huellaDelPedido(entrada, motivo.valor);
          const hecha = await tx.cobrosDeEstadia.devolucionPorId(contexto.empresaId, id);
          if (hecha !== null) {
            return hecha.huella === huella
              ? ok({ cobroId, yaEstaba: true })
              : err("CLAVE_REUTILIZADA");
          }
          const cobro = await tx.cobrosDeEstadia.porId(contexto.empresaId, cobroId);
          if (cobro === null || cobro.estadiaId !== estadia.id) return err("COBRO_NO_ENCONTRADO");
          if (cobro.anulado) return err("COBRO_YA_ANULADO");
          // La misma regla con la que 0303 no deja anularla: con una factura que sigue valiendo, antes va su nota de crédito (la base también lo frena).
          const senas = await senasDeLaEstadiaEnTx(tx, contexto, estadia.id);
          if (senas.some((s) => s.cobroId === cobroId && s.factura !== null)) {
            return err("COBRO_CON_FACTURA_VINCULADA");
          }
          if (await estaDescontado(tx, contexto, estadia, cobroId)) {
            return err("COBRO_YA_DESCONTADO");
          }
          // Lo dejado a favor del cliente no se devuelve: antes se anula esa resolución (la base también lo frena).
          if (await superaLoQueSePuedeDevolver(tx, contexto, estadia, cobroId, entrada.importe)) {
            return err("SENA_DEJADA_A_FAVOR");
          }
          const devuelta = await d.devolucion.devolverEnTx(tx, contexto, persona, {
            clave: id,
            ingresoId: cobro.ingresoId,
            cajaId: entrada.cajaId,
            medioDePagoId: entrada.medioDePagoId,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            importe: entrada.importe,
            motivo: motivo.valor,
            confirmaciones: entrada.confirmaciones,
          });
          if (!devuelta.ok) return devuelta;
          // Sin fila propia pero con la plata ya devuelta con esta clave: la clave se usó para otra cosa.
          if (devuelta.valor.yaExistia) return err("CLAVE_REUTILIZADA");
          await tx.cobrosDeEstadia.insertarDevolucion(contexto.empresaId, {
            id,
            sucursalId: estadia.sucursalId,
            estadiaId: estadia.id,
            cobroId,
            movimientoDeDineroId: devuelta.valor.movimientoDeDineroId,
            asientoId: devuelta.valor.asientoId,
            motivo: motivo.valor,
            huella,
            devueltoPor: persona,
            devueltoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, persona, {
            accion: "COBRO_DE_ESTADIA_DEVUELTO",
            entidad: "estadia",
            entidadId: estadia.id,
            despues: {
              cobroId,
              devolucionId: id,
              importe: entrada.importe.monto,
              motivo: motivo.valor,
            },
          });
          return ok({ cobroId, yaEstaba: false });
        },
      );
    return traducirErrores(await d.devolucion.repetirSiOtroGano(correr), ["CLAVE_REUTILIZADA"]);
  };
}
