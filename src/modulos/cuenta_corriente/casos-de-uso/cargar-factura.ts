import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import {
  esUuidCanonico,
  sucursalId as aSucursalId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  registrarAsientoEnTx,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  CLASE_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  claveDelCargoDeFactura,
} from "../dominio/cargo-de-factura";
import { excesoDelLimite } from "../dominio/cargo-de-venta";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { RepositorioDeFacturasCargadas } from "../persistencia/repositorio-de-facturas-cargadas";
import type { TxDeCuentaCorriente } from "./contrato";
import { repetirSiOtroGano } from "./comun";

/** Lo que la carga de una factura necesita de la transacción de quien la llama (la composición): la ficha, el libro entero (escribe el asiento), la marca, la auditoría y la autorización. */
export type TxDeFacturaACuenta = Pick<
  TxDeCuentaCorriente,
  "cuentasDeClientes" | "autorizacion" | "auditoria"
> &
  TxDeSaldos &
  Readonly<{ facturasCargadas: RepositorioDeFacturasCargadas }>;

export type EntradaDeCargarFactura = Readonly<{
  /** La factura AUTORIZADA (a mano o de estadía, a cuenta corriente) que la composición ya leyó (el disparador de la base lo vuelve a comprobar al marcarla). */
  comprobanteId: string;
  clienteId: string;
  /** Lo que va a la cuenta (pesos): el total, o lo que falta cobrar si la factura lo dice (0276). */
  total: Importe;
  /** La sucursal del comprobante: el centro de costo del cargo (todo el total a ella). */
  sucursalId: string;
  /** El día de emisión (Argentina): de él corre el plazo del vencimiento si la factura no trae uno impreso. */
  fechaDeEmision: FechaCivil;
  /** El vencimiento de pago impreso en la factura, si lo tiene. */
  vencimientoDePago: FechaCivil | null;
}>;

export type ErrorAlCargarFactura =
  | "CLIENTE_SIN_CUENTA_HABILITADA"
  | "CUENTA_SUSPENDIDA"
  | "ACTOR_REQUERIDO"
  | "DATOS_INVALIDOS"
  | "VENCIMIENTO_INVALIDO"
  | ErrorDeAlcance
  | MotivoDeRechazo
  | ErrorDelLibro;

export type FacturaCargada = Readonly<{ asientoId: string; yaExistia: boolean }>;

/**
 * LAS CONDICIONES para que una factura se pueda cargar a la cuenta de un cliente: el permiso de quien la emite, su sucursal y una cuenta HABILITADA (tomada `FOR UPDATE`: quien la suspende espera). Las usa la carga
 * y, ANTES de autorizar nada en ARCA, la emisión de una factura a cuenta: una regla, un lugar.
 */
export async function exigirQuePuedaCargarse(
  tx: TxDeFacturaACuenta,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  datos: Readonly<{ clienteId: string; sucursalId: string }>,
): Promise<Resultado<Ficha, ErrorAlCargarFactura>> {
  const permiso = await exigirAccion(reglas, "cuenta_corriente.cargar_a_cuenta", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  if (contexto.personaId === null) return err("ACTOR_REQUERIDO");
  if (!esUuidCanonico(datos.clienteId) || !esUuidCanonico(datos.sucursalId)) {
    return err("DATOS_INVALIDOS");
  }
  // El alcance se lee en la misma transacción: quien emitió la factura tiene que seguir pudiendo operar en su sucursal (si no, no se asienta en su nombre).
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    aSucursalId(datos.sucursalId),
  );
  if (!alcance.ok) return alcance;
  const ficha = await tx.cuentasDeClientes.obtenerPorParteParaActualizar(
    contexto.empresaId,
    datos.clienteId,
  );
  if (ficha === null) return err("CLIENTE_SIN_CUENTA_HABILITADA");
  if (ficha.estado !== "HABILITADA") return err("CUENTA_SUSPENDIDA");
  return ok(ficha);
}

type Ficha = NonNullable<
  Awaited<ReturnType<TxDeFacturaACuenta["cuentasDeClientes"]["obtenerPorParteParaActualizar"]>>
>;

/**
 * Carga a la cuenta del cliente una factura hecha a mano o de estadía (A; dueño, 18/12/2026: «Un cargo en cuenta corriente»), DENTRO de la transacción de quien llama (la composición: el trabajo del barrido, con el contexto
 * de la persona que emitió la factura). Orden:
 *  1. Guard `cuenta_corriente.cargar_a_cuenta` y actor: sin persona en el contexto, `ACTOR_REQUERIDO`.
 *  2. La ficha del cliente se toma `FOR UPDATE` ANTES de leer nada más (como el cargo de un ticket): dos cargas al mismo cliente se turnan y quien suspende la cuenta espera. Sin ficha, `CLIENTE_SIN_CUENTA_HABILITADA`; suspendida,
 *     `CUENTA_SUSPENDIDA`: en los dos casos no se escribe NADA (ni marca: pueden cambiar y la factura se podrá cargar después).
 *  3. Idempotencia: con marca para esa factura, no se escribe nada (`yaExistia`); la única de la base arbitra dos cargas a la vez.
 *  4. SUPUESTO (DEC-CCL-021): el LÍMITE de crédito no frena una factura que ya está autorizada (no se puede «no haberla hecho»); si la deuda pasa el límite queda constancia en la auditoría.
 *  5. El asiento `A_COBRAR` por el total, con vencimiento = el impreso en la factura o, si no, la fecha de emisión + el plazo de la ficha, origen = la factura y clave determinista; y la marca `CARGADA` con el asiento.
 *     El importe es el total de la factura, en pesos y en centavos enteros, sin redondeo.
 * Todo o nada: si falla el asiento o la marca, no queda ninguno de los dos. La auditoría lleva identificadores e importes, nunca datos de la persona.
 */
export async function cargarFacturaEnTx(
  tx: TxDeFacturaACuenta,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeCargarFactura,
): Promise<Resultado<FacturaCargada, ErrorAlCargarFactura>> {
  const persona = contexto.personaId;
  if (
    persona !== null &&
    (!esUuidCanonico(entrada.comprobanteId) ||
      entrada.total.unidades <= 0n ||
      entrada.total.moneda !== ARS)
  ) {
    return err("DATOS_INVALIDOS");
  }
  const puede = await exigirQuePuedaCargarse(tx, contexto, reglas, entrada);
  if (!puede.ok) return puede;
  const ficha = puede.valor;
  if (persona === null) return err("ACTOR_REQUERIDO");
  const { empresaId, ahora } = contexto;

  const previa = await tx.facturasCargadas.deLaFactura(empresaId, entrada.comprobanteId);
  if (previa !== null) {
    return previa.asientoId === null
      ? err("DATOS_INVALIDOS")
      : ok({ asientoId: previa.asientoId, yaExistia: true });
  }

  const saldo = await tx.saldos.saldoDeParte(empresaId, entrada.clienteId, "A_COBRAR");
  const exceso = excesoDelLimite(ficha.limite, saldo, entrada.total);
  const vence =
    entrada.vencimientoDePago !== null
      ? ok(entrada.vencimientoDePago)
      : sumarDiasCiviles(entrada.fechaDeEmision, ficha.plazoDias);
  if (!vence.ok) return err("VENCIMIENTO_INVALIDO");

  const asiento = await registrarAsientoEnTx(tx, contexto, {
    parteId: entrada.clienteId,
    sentido: "A_COBRAR",
    clase: CLASE_DEL_CARGO_DE_FACTURA,
    importe: entrada.total,
    origen: { tipo: ORIGEN_DEL_CARGO_DE_FACTURA, id: entrada.comprobanteId, orden: 1 },
    venceEl: vence.valor,
    clave: claveDelCargoDeFactura(entrada.comprobanteId),
    hechoEn: ahora,
    distribucion: [{ centroDeCosto: entrada.sucursalId, importe: entrada.total }],
  });
  if (!asiento.ok) return asiento;
  await tx.facturasCargadas.insertarCargada({
    empresa: empresaId,
    comprobanteId: entrada.comprobanteId,
    importe: entrada.total,
    asientoId: asiento.valor.asientoId,
    cargadaPor: persona,
    cargadaEn: ahora,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "cuenta_corriente.factura_cargada",
    entidad: "factura_cargada_a_cuenta",
    entidadId: entrada.comprobanteId,
    despues: {
      comprobanteId: entrada.comprobanteId,
      parteId: entrada.clienteId,
      asientoId: asiento.valor.asientoId,
      total: importeATexto(entrada.total),
      venceEl: vence.valor,
      // SUPUESTO (DEC-CCL-021): el límite no frena una factura ya autorizada; si lo pasa, queda dicho (el exceso y el saldo de antes).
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
  return ok({ asientoId: asiento.valor.asientoId, yaExistia: asiento.valor.yaExistia });
}

/** Las únicas que dicen «otro ya cargó esta factura»: la marca, el asiento por su clave o por su origen. */
const UNICAS_DE_LA_FACTURA_CARGADA = [
  "factura_cargada_comprobante_uk",
  "factura_cargada_asiento_uk",
  "asiento_de_saldo_clave_uk",
  "asiento_de_saldo_origen_uk",
] as const;

/** Dos cargas de la misma factura a la vez: la que pierde la carrera vuelve a correr UNA vez, ve lo hecho y devuelve `yaExistia`. */
export function repetirSiLaFacturaYaSeCargo<T, E>(
  correr: () => Promise<Resultado<T, E | ErrorDePersistencia>>,
): Promise<Resultado<T, E | ErrorDePersistencia>> {
  return repetirSiOtroGano(correr, UNICAS_DE_LA_FACTURA_CARGADA);
}
