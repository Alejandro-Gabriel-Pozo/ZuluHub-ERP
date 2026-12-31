import type { RepositorioDeInterruptores } from "../../empresas/publico";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirPerilla, type ErrorDePerilla } from "../../../capacidades/planes/derechos";
import { INTERRUPTORES_DEL_NEGOCIO } from "../../../capacidades/planes/interruptores-del-negocio";
import type { ClavePerilla } from "../../../capacidades/planes/perillas";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import {
  dejarConstancia,
  ES_UUID,
  exigirLaSucursal,
  prepararCaso,
  type ErrorPrevio,
} from "./comun";
import type { TxDeReservas } from "./contrato";
import { bloquearCuentaYEstadia, saldoDeLaEstadia, superaElSaldo } from "./cuenta-en-tx";
import { clienteParaCobrarEnTx, FICHA_NUEVA } from "./ficha-del-huesped";
import { DECLARACIONES_DE_COBRO } from "./declaraciones-de-cobro";
import { cobrosVigentesDeLaEstadiaEnTx } from "../consultas/cobros-en-tx";
import type { ErrorDeReservas } from "./errores";
import type { MedioDelCobro, SenaParaReservas } from "./puertos-de-cobro";
import { traducirErrores } from "./traducir";

export type EntradaDeRegistrarCobro = Readonly<{
  /** Lo genera la pantalla por intento: es el id del cobro y la clave de idempotencia. */
  id: string;
  estadiaId: string;
  /** La caja abierta donde entra la plata. */
  cajaId: string;
  cobros: readonly MedioDelCobro[];
  /** Ante fichas parecidas: el id de la elegida o `NUEVA`. */
  ficha?: string | undefined;
}>;

export type SalidaDeRegistrarCobro = Readonly<{
  cobroId: string;
  ingresoId: string;
  total: ImporteJson;
  yaEstaba: boolean;
}>;

/** La transacción del cobro, además, lee lo que el plan enciende. */
export type TxDeCobroDeReservas = TxDeReservas &
  Readonly<{
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
    interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">;
  }>;

export type DependenciasDeCobroDeReservas<Tx extends TxDeCobroDeReservas, E> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  sena: SenaParaReservas<Tx, E>;
}>;

/** Lo que el negocio dejó en su configuración (DEC-RES-137); sin haberlo tocado, el valor por defecto de la función. */
const cobraSenas = async (tx: TxDeCobroDeReservas, contexto: ContextoOperativo): Promise<boolean> =>
  (await tx.interruptoresDeEmpresa.ultimo(contexto.empresaId, "cobro_de_senas"))?.encendido ??
  INTERRUPTORES_DEL_NEGOCIO.cobro_de_senas.porDefecto;

/** Qué se pidió, para reconocer la repetición: la misma clave con otro pedido es `CLAVE_REUTILIZADA`. */
const huellaDelPedido = (e: EntradaDeRegistrarCobro): string =>
  huellaDeComando(
    "COBRO_DE_ESTADIA",
    // La elección de ficha es parte del pedido; sin elección la huella es la de siempre.
    [
      e.estadiaId.toLowerCase(),
      e.cajaId.toLowerCase(),
      ...(e.ficha === undefined ? [] : [e.ficha.toLowerCase()]),
    ],
    e.cobros.map((c) => [
      c.medioDePagoId.toLowerCase(),
      c.cuentaDeCobroId?.toLowerCase() ?? "",
      c.importe.monto,
      c.importe.moneda,
      c.datos?.cupon ?? "",
      c.datos?.ultimos4 ?? "",
      c.datos?.marcaDeTarjetaId ?? "",
      String(c.datos?.cuotas ?? ""),
      c.datos?.dni ?? "",
    ]),
  );

/**
 * Cobrar la seña de una estadía (guard `reservas.registrar_cobro`, y el de Caja `ingresos_de_dinero.registrar` que exige la pieza de la seña; la sucursal en el alcance; la caja abierta): la plata
 * entra a la caja, queda como seña del cliente y atada a la estadía, todo junto o nada. Sin cliente vinculado, usa el de la reserva o arma la ficha, y vincula sus habitaciones en la misma transacción (DEC-RES-138). No se cobra una estadía cancelada o que no se presentó, ni más que el saldo (una noche sin
 * precio no se cobra), y solo si el plan de la empresa enciende `cobro_de_senas`; con el cobro de señas apagado por el negocio, solo entra el pago al salir. Repetición (`YA_ESTABA`): el mismo id con el mismo pedido devuelve lo hecho. Concurrencia: la cuenta y la estadía se toman `FOR UPDATE`; dos cobros a la vez se serializan.
 */
export function armarRegistrarCobroDeEstadia<Tx extends TxDeCobroDeReservas, E>(
  d: DependenciasDeCobroDeReservas<Tx, E>,
) {
  type Fallo = ErrorDeReservas | ErrorPrevio | ErrorDePerilla<ClavePerilla> | E;
  return async function registrarCobroDeEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarCobro,
  ): Promise<Resultado<SalidaDeRegistrarCobro, Fallo | ErrorDePersistencia>> {
    if (![entrada.id, entrada.estadiaId, entrada.cajaId].every((v) => ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const ficha =
      entrada.ficha === undefined || entrada.ficha === FICHA_NUEVA
        ? entrada.ficha
        : entrada.ficha.toLowerCase();
    if (ficha !== undefined && ficha !== FICHA_NUEVA && !ES_UUID.test(ficha)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const id = entrada.id.toLowerCase();
    const huella = huellaDelPedido(entrada);
    const correr = () =>
      d.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeRegistrarCobro, Fallo>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            d.reglas,
            DECLARACIONES_DE_COBRO.registrarCobroDeEstadia.accion,
          );
          if (!previo.ok) return previo;
          const persona = previo.valor.persona;
          // Sin cliente se va a vincular toda la reserva: sus habitaciones se toman antes, siempre en el mismo orden.
          const previa = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
          if (previa !== null && previa.parteId === null && previa.reservaId !== null) {
            await tx.estadias.bloquearLasDeLaReserva(contexto.empresaId, previa.reservaId);
          }
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return err(tomadas.error as ErrorDeReservas);
          const { estadia, cuenta } = tomadas.valor;
          const alcance = await exigirLaSucursal(tx, contexto, estadia.sucursalId);
          if (!alcance.ok) return alcance;
          const hecho = await tx.cobrosDeEstadia.porId(contexto.empresaId, id);
          if (hecho !== null) {
            if (hecho.huella !== huella) return err("CLAVE_REUTILIZADA");
            const ingreso = await tx.movimientosDeDinero.obtener(
              contexto.empresaId,
              hecho.ingresoId,
            );
            if (ingreso === null) throw new Error("un cobro sin su ingreso de dinero");
            return ok({
              cobroId: id,
              ingresoId: hecho.ingresoId,
              total: importeAJson(ingreso.importe),
              yaEstaba: true,
            });
          }
          // Después de reconocer la repetición: apagarlo no impide saber que un cobro ya hecho entró.
          const incluido = exigirPerilla(
            await tx.derechos.deLaEmpresa(contexto),
            "cobro_de_senas",
            { empresaId: contexto.empresaId },
          );
          if (!incluido.ok) return incluido;
          if (estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW") {
            return err("ESTADIA_CERRADA");
          }
          // Sin cliente, el cobro lo busca en la reserva o arma la ficha ahí mismo (DEC-RES-138), en esta transacción.
          let clienteId = estadia.parteId;
          if (clienteId !== null && ficha !== undefined && ficha !== clienteId) {
            return err("FICHA_ELEGIDA_NO_DISPONIBLE");
          }
          if (clienteId === null) {
            const hallado = await clienteParaCobrarEnTx(
              tx,
              contexto,
              d.reglas,
              persona,
              estadia,
              ficha,
            );
            if (!hallado.ok) return hallado;
            clienteId = hallado.valor;
          }
          // Lo que falta pagar, ANTES de cobrar: la cuenta más las noches pactadas sin pasar, menos lo ya cobrado.
          const enLaCuenta =
            cuenta === null
              ? "0.00"
              : await tx.cuentasDeEstadia.sumaDeLosCargos(contexto.empresaId, cuenta.id);
          const sinPasar = (
            await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id)
          ).filter((r) => r.liquidacionId === null);
          // Lo que sigue cobrado, señas y pagos: sin lo anulado y sin lo devuelto.
          const vigentes = await cobrosVigentesDeLaEstadiaEnTx(tx, contexto, {
            estadiaId: estadia.id,
            sucursalId: estadia.sucursalId,
          });
          const cobrados = (vigentes ?? []).map((c) => c.total.monto);
          const saldo = saldoDeLaEstadia(enLaCuenta, sinPasar, cobrados);
          const sena = await d.sena.registrarEnTx(tx, contexto, persona, {
            clave: id,
            clienteId,
            cajaId: entrada.cajaId,
            cobros: entrada.cobros,
          });
          if (!sena.ok) return sena;
          const s = sena.valor;
          // Sin fila propia pero con el ingreso hecho: esa clave ya se usó para otro cobro.
          if (s.yaExistia) return err("CLAVE_REUTILIZADA");
          if (s.sucursalId !== estadia.sucursalId) return err("SUCURSAL_FUERA_DE_ALCANCE");
          const total = importeATexto(s.total);
          // La plata ya está en esta transacción: al devolver el error se deshace entera.
          if (superaElSaldo(saldo, total)) return err("COBRO_SUPERA_EL_SALDO");
          await tx.cobrosDeEstadia.insertar(contexto.empresaId, {
            id,
            sucursalId: estadia.sucursalId,
            estadiaId: estadia.id,
            clienteId,
            ingresoId: s.ingresoId,
            asientoId: s.asientoId,
            huella,
            cobradoPor: persona,
            cobradoEn: contexto.ahora,
          });
          // Si es seña o pago al salir lo decide la base al guardarlo (0311). Apagar el cobro de señas corta solo la seña; al rechazarla se deshace todo.
          const guardado = await tx.cobrosDeEstadia.porId(contexto.empresaId, id);
          if (guardado?.tipo !== "PAGO" && !(await cobraSenas(tx, contexto))) {
            return err("COBRO_DE_SENAS_APAGADO");
          }
          await dejarConstancia(tx, contexto, persona, {
            accion: "COBRO_DE_ESTADIA_REGISTRADO",
            entidad: "estadia",
            entidadId: estadia.id,
            despues: { cobroId: id, ingresoId: s.ingresoId, total },
          });
          return ok({
            cobroId: id,
            ingresoId: s.ingresoId,
            total: importeAJson(s.total),
            yaEstaba: false,
          });
        },
      );
    return traducirErrores(await d.sena.repetirSiOtroGano(correr), [
      "CLAVE_REUTILIZADA",
      "ESTADIA_CERRADA",
      "COBRO_SUPERA_EL_SALDO",
    ]);
  };
}
