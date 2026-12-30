import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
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
import { estaDescontado, tieneResolucion } from "../consultas/cobros-en-tx";
import { DECLARACIONES_DE_COBRO } from "./declaraciones-de-cobro";
import type { ErrorDeReservas } from "./errores";
import type { AnulacionDeSenaParaReservas } from "./puertos-de-cobro";
import { traducirErrores } from "./traducir";

export type EntradaDeAnularCobro = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la anulación y la clave de idempotencia. */
  id: string;
  estadiaId: string;
  cobroId: string;
  motivo: string;
}>;

export type SalidaDeAnularCobro = Readonly<{ cobroId: string; yaEstaba: boolean }>;

export type DependenciasDeAnulacionDeCobro<Tx extends TxDeReservas, E> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  anulacion: AnulacionDeSenaParaReservas<Tx, E>;
}>;

/**
 * Anular una seña mal cargada, ENTERA y con motivo (DEC-RES-125 y 126): el ingreso de Caja se anula (solo con la caja de ese cobro abierta), la seña sale de la cuenta del cliente y queda quién,
 * cuándo y por qué, todo junto o nada. El cobro no se borra. Pide `movimientos_caja.anular`, `devoluciones.registrar`, `folios.ver` y, si lo cargó otra persona, `movimientos_caja.anular_de_otros`, y la
 * sucursal en el alcance; no pide permisos ni el módulo de Cuenta corriente. No mira `cobro_de_senas`: apagar el cobro no impide corregir.
 * Repetición (`YA_ESTABA`): el mismo id con el mismo pedido devuelve lo hecho. Concurrencia: cuenta y estadía `FOR UPDATE`; un cobro se anula una sola vez (restricción única).
 */
export function armarAnularCobroDeEstadia<Tx extends TxDeReservas, E>(
  d: DependenciasDeAnulacionDeCobro<Tx, E>,
) {
  type Fallo = ErrorDeReservas | ErrorPrevio | "COBRO_YA_DESCONTADO" | "SENA_YA_RESUELTA" | E;
  return async function anularCobroDeEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularCobro,
  ): Promise<Resultado<SalidaDeAnularCobro, Fallo | ErrorDePersistencia>> {
    if (![entrada.id, entrada.estadiaId, entrada.cobroId].every((v) => ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const id = entrada.id.toLowerCase();
    const cobroId = entrada.cobroId.toLowerCase();
    const motivo = motivoObligatorio(entrada.motivo);
    const declaracion = DECLARACIONES_DE_COBRO.anularCobroDeEstadia;
    const correr = () =>
      d.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeAnularCobro, Fallo>> => {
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
          const hecha = await tx.cobrosDeEstadia.anulacionPorId(contexto.empresaId, id);
          if (hecha !== null) {
            const igual =
              hecha.cobroId === cobroId &&
              hecha.estadiaId === estadia.id &&
              hecha.motivo === motivo.valor;
            return igual ? ok({ cobroId, yaEstaba: true }) : err("CLAVE_REUTILIZADA");
          }
          const cobro = await tx.cobrosDeEstadia.porId(contexto.empresaId, cobroId);
          if (cobro === null || cobro.estadiaId !== estadia.id) return err("COBRO_NO_ENCONTRADO");
          if (cobro.anulado) return err("COBRO_YA_ANULADO");
          if (await estaDescontado(tx, contexto, estadia, cobroId)) {
            return err("COBRO_YA_DESCONTADO");
          }
          if (await tieneResolucion(tx, contexto, estadia.id, cobroId)) {
            return err("SENA_YA_RESUELTA");
          }
          const anulado = await d.anulacion.anularEnTx(tx, contexto, persona, {
            clave: id,
            ingresoId: cobro.ingresoId,
            motivo: motivo.valor,
          });
          if (!anulado.ok) return anulado;
          // Sin fila propia pero con la caja ya anulada con esta clave: la clave se usó para otra cosa.
          if (anulado.valor.yaExistia) return err("CLAVE_REUTILIZADA");
          await tx.cobrosDeEstadia.insertarAnulacion(contexto.empresaId, {
            id,
            sucursalId: estadia.sucursalId,
            estadiaId: estadia.id,
            cobroId,
            motivo: motivo.valor,
            anuladoPor: persona,
            anuladoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, persona, {
            accion: "COBRO_DE_ESTADIA_ANULADO",
            entidad: "estadia",
            entidadId: estadia.id,
            despues: { cobroId, anulacionId: id, motivo: motivo.valor },
          });
          return ok({ cobroId, yaEstaba: false });
        },
      );
    return traducirErrores(await d.anulacion.repetirSiOtroGano(correr), [
      "CLAVE_REUTILIZADA",
      "COBRO_YA_ANULADO",
    ]);
  };
}
