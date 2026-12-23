import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  esUuidCanonico,
  sucursalId as aSucursalId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  anularAsientoEnTx,
  registrarAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  claveDeLaAnulacionDelCargoDeComprobanteCargado,
  claveDelCargoDeComprobanteCargado,
  DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO,
  ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO,
} from "../dominio/cargo-de-comprobante-cargado";
import { CLASE_DEL_CARGO_DE_FACTURA } from "../dominio/cargo-de-factura";
import { excesoDelLimite } from "../dominio/cargo-de-venta";
import type { RepositorioDeComprobantesACuenta } from "../persistencia/repositorio-de-comprobantes-a-cuenta";
import type { TxDeCuentaCorriente } from "./contrato";

export type TxDeComprobanteACuenta = Pick<
  TxDeCuentaCorriente,
  "cuentasDeClientes" | "autorizacion" | "auditoria"
> &
  TxDeSaldos &
  Readonly<{ comprobantesACuenta: RepositorioDeComprobantesACuenta }>;

export type EntradaDeCargarComprobanteACuenta = Readonly<{
  comprobanteId: string;
  clienteId: string;
  total: Importe;
  sucursalId: string;
  fechaDelComprobante: FechaCivil;
  vencimientoDePago: FechaCivil | null;
}>;

export type ErrorAlCargarComprobanteACuenta =
  | "CLIENTE_SIN_CUENTA_HABILITADA"
  | "CUENTA_SUSPENDIDA"
  | "ACTOR_REQUERIDO"
  | "DATOS_INVALIDOS"
  | "VENCIMIENTO_INVALIDO"
  | MotivoDeRechazo
  | ErrorDeAlcance
  | ErrorDelLibro;

/**
 * El cargo de una factura cargada a mano «a cuenta», DENTRO de la transacción de quien carga, completa o corrige el comprobante (quien ya tiene tomado el comprobante: el orden de bloqueo es comprobante →
 * cliente). Guard `cuenta_corriente.cargar_a_cuenta`. La ficha del cliente se toma `FOR UPDATE`; sin ficha habilitada no se escribe NADA y la carga entera se deshace. El límite de crédito no frena una
 * factura ya hecha (DEC-CCL-021): queda en la auditoría. Repetir no duplica (marca única y clave derivada del comprobante).
 */
export async function cargarComprobanteACuentaEnTx(
  tx: TxDeComprobanteACuenta,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeCargarComprobanteACuenta,
): Promise<Resultado<null, ErrorAlCargarComprobanteACuenta>> {
  const permiso = await exigirAccion(reglas, "cuenta_corriente.cargar_a_cuenta", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const persona = contexto.personaId;
  if (persona === null) return err("ACTOR_REQUERIDO");
  if (
    !esUuidCanonico(entrada.comprobanteId) ||
    !esUuidCanonico(entrada.clienteId) ||
    !esUuidCanonico(entrada.sucursalId) ||
    entrada.total.unidades <= 0n ||
    entrada.total.moneda !== ARS
  ) {
    return err("DATOS_INVALIDOS");
  }
  // Quien carga tiene que poder operar en la sucursal del comprobante (se lee en la misma transacción), como en 0209.
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    aSucursalId(entrada.sucursalId),
  );
  if (!alcance.ok) return alcance;
  const { empresaId, ahora } = contexto;
  const ficha = await tx.cuentasDeClientes.obtenerPorParteParaActualizar(
    empresaId,
    entrada.clienteId,
  );
  if (ficha === null) return err("CLIENTE_SIN_CUENTA_HABILITADA");
  if (ficha.estado !== "HABILITADA") return err("CUENTA_SUSPENDIDA");
  if ((await tx.comprobantesACuenta.asientoDe(empresaId, entrada.comprobanteId)) !== null) {
    return ok(null);
  }
  const saldo = await tx.saldos.saldoDeParte(empresaId, entrada.clienteId, "A_COBRAR");
  const exceso = excesoDelLimite(ficha.limite, saldo, entrada.total);
  const vence =
    entrada.vencimientoDePago !== null
      ? ok(entrada.vencimientoDePago)
      : sumarDiasCiviles(entrada.fechaDelComprobante, ficha.plazoDias);
  if (!vence.ok) return err("VENCIMIENTO_INVALIDO");
  const asiento = await registrarAsientoEnTx(tx, contexto, {
    parteId: entrada.clienteId,
    sentido: "A_COBRAR",
    clase: CLASE_DEL_CARGO_DE_FACTURA,
    importe: entrada.total,
    origen: { tipo: ORIGEN_DEL_CARGO_DE_COMPROBANTE_CARGADO, id: entrada.comprobanteId, orden: 1 },
    venceEl: vence.valor,
    clave: claveDelCargoDeComprobanteCargado(entrada.comprobanteId),
    hechoEn: ahora,
    distribucion: [{ centroDeCosto: entrada.sucursalId, importe: entrada.total }],
  });
  if (!asiento.ok) return asiento;
  await tx.comprobantesACuenta.insertar({
    empresa: empresaId,
    comprobanteId: entrada.comprobanteId,
    importe: entrada.total,
    asientoId: asiento.valor.asientoId,
    cargadoPor: persona,
    cargadoEn: ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "cuenta_corriente.comprobante_cargado_a_cuenta",
    entidad: "comprobante_cargado_a_cuenta",
    entidadId: entrada.comprobanteId,
    despues: {
      comprobanteId: entrada.comprobanteId,
      parteId: entrada.clienteId,
      asientoId: asiento.valor.asientoId,
      total: importeATexto(entrada.total),
      venceEl: vence.valor,
      ...(exceso === null
        ? {}
        : {
            excedeElLimite: true,
            exceso: importeATexto(exceso),
            limite: importeATexto(ficha.limite),
            saldoPrevio: importeATexto(saldo),
          }),
    },
  });
  return ok(null);
}

export type ErrorAlRevertirElCargo = "CARGO_CON_COBRANZAS" | ErrorDelLibro;

/**
 * El espejo del cargo al anular o corregir el comprobante, en la MISMA transacción. Sin cargo, no hace nada. Con algo ya imputado (cobranza o compensación) NO se anula (`CARGO_CON_COBRANZAS`): primero se
 * deshace esa imputación; el libro la desharía solo y la plata quedaría sin destino. La transacción es serializable: una cobranza que llega a la vez hace fallar a una de las dos.
 */
export async function revertirCargoDeComprobanteEnTx(
  tx: TxDeComprobanteACuenta,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Resultado<null, ErrorAlRevertirElCargo>> {
  const asientoId = await tx.comprobantesACuenta.asientoDe(contexto.empresaId, comprobanteId);
  if (asientoId === null) return ok(null);
  // La fila se toma ANTES de mirar lo imputado: anular deshace imputaciones, así que un cobro no puede entrar en el medio.
  const estado = await tx.saldos.estadoDeAsiento(contexto.empresaId, asientoId, "bloquear");
  if (estado === null) return err("ASIENTO_NO_ENCONTRADO");
  if (estado.anulado) return ok(null);
  if (estado.imputado.unidades > 0n) return err("CARGO_CON_COBRANZAS");
  const espejo = await anularAsientoEnTx(tx, contexto, {
    asientoId,
    detalle: DETALLE_DE_LA_ANULACION_DEL_CARGO_DE_COMPROBANTE_CARGADO,
    clave: claveDeLaAnulacionDelCargoDeComprobanteCargado(comprobanteId),
  });
  return espejo.ok ? ok(null) : espejo;
}
