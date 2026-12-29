import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAccion } from "../capacidades/permisos/exigir";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { sucursalId } from "../primitivas/identificadores/marca";
import { huellaDeComando } from "../primitivas/libro/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import {
  esErrorDePersistencia,
  type ErrorDePersistencia,
  type Transacciones,
} from "../puertos/transacciones";
import { DECLARACIONES_DE_FACTURA_T } from "../modulos/fiscal/publico";
import { cargosAFacturarEnTx, type MotivoDeQuitarFacturaT } from "../modulos/reservas/publico";
import { TOLERANCIA_DE_CIERRE_DE_IMPORTACION } from "../modulos/venta_sin_emision/publico";
import type { TxDeApp } from "./conexiones";

/**
 * LA FACTURA T DE UNA ESTADÍA (0302): la que se hizo en ARCA y se cargó en «Comprobantes de venta» se vincula a las noches que cubre, que quedan facturadas. La composición es el único
 * lugar donde se tocan Reservas y las ventas cargadas. Todo en UNA transacción serializable (vínculo, noches y auditoría); nada se envía a ARCA ni se emite.
 *  - Vincular es facturar: `comprobantes.emitir`. «Quitar la T vinculada»: solo quien tiene `comprobantes.quitar_factura_t` (gerente y administrador). La sucursal, en el alcance.
 *  - La clave (`vinculoId`) es la idempotencia: repetir el mismo pedido devuelve el mismo vínculo; la clave con otro pedido, `CLAVE_REUTILIZADA`.
 *  - Los importes salen de la base: las noches elegidas tienen que sumar lo que la T factura ANTES del reintegro (neto + no gravado + exento + IVA), con la tolerancia del importador.
 *  - Que la noche no quede en la T y en otra factura, ni a la vez, lo garantiza la base (0302).
 */

export type ErrorDeFacturaT =
  | MotivoDeRechazo
  | ErrorDePersistencia
  | "IDENTIFICADOR_INVALIDO"
  | "SELECCION_INVALIDA"
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "CLAVE_REUTILIZADA"
  | "ESTADIA_SIN_CUENTA"
  | "CARGOS_NO_PENDIENTES"
  | "COMPROBANTE_NO_ENCONTRADO"
  | "NO_ES_FACTURA_T"
  | "COMPROBANTE_ANULADO"
  | "FACTURA_T_A_CUENTA"
  | "NOCHES_NO_SUMAN_LA_FACTURA"
  | "ESTADIA_YA_TIENE_FACTURA_T"
  | "FACTURA_T_YA_VINCULADA"
  | "VINCULO_NO_ENCONTRADO"
  | "MOTIVO_INVALIDO";

export type DependenciasDeFacturaT = Readonly<{
  transacciones: Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
}>;

export type EntradaDeVincularFacturaT = Readonly<{
  /** La clave del vínculo (la genera la pantalla por intento). */
  vinculoId: string;
  estadiaId: string;
  sucursalId: string;
  comprobanteCargadoId: string;
  /** Las noches que la T cubre, `YYYY-MM-DD`. */
  noches: readonly string[];
}>;

export type EntradaDeQuitarFacturaT = Readonly<{ vinculoId: string; motivo: string }>;

type Vinculado = Resultado<Readonly<{ vinculoId: string; yaExistia: boolean }>, ErrorDeFacturaT>;
type Quitado = Resultado<Readonly<{ vinculoId: string; yaEstaba: boolean }>, ErrorDeFacturaT>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAXIMO_DE_NOCHES = 1000;

type ConPersona = ContextoOperativo &
  Readonly<{ personaId: NonNullable<ContextoOperativo["personaId"]> }>;

const unidades = (texto: string): bigint => importeDesdeTexto(ARS, texto).unidades;

async function vincularEnTx(
  tx: TxDeApp,
  reglas: ReglasDeEmpresa,
  contexto: ConPersona,
  entrada: EntradaDeVincularFacturaT,
): Promise<Vinculado> {
  const { empresaId } = contexto;
  const permiso = await exigirAccion(
    reglas,
    DECLARACIONES_DE_FACTURA_T.vincularFacturaT.accion,
    () => tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    sucursalId(entrada.sucursalId),
  );
  if (!alcance.ok) return alcance;

  const noches = [...entrada.noches].sort();
  const huella = huellaDeComando(
    "VINCULAR_FACTURA_T",
    [entrada.estadiaId, entrada.sucursalId, entrada.comprobanteCargadoId],
    [noches],
  );
  const previo = await tx.facturasT.porId(empresaId, entrada.vinculoId);
  if (previo !== null) {
    return previo.huella === huella
      ? ok({ vinculoId: previo.id, yaExistia: true })
      : err("CLAVE_REUTILIZADA");
  }

  // Toma la cuenta `FOR UPDATE`: facturar y vincular a la vez se ponen en fila sobre ella.
  const cuenta = await cargosAFacturarEnTx(tx, contexto, {
    estadiaId: entrada.estadiaId,
    sucursalId: entrada.sucursalId,
  });
  if (cuenta === null) return err("ESTADIA_SIN_CUENTA");
  const factura = await tx.comprobantesCargados.bloquear(empresaId, entrada.comprobanteCargadoId);
  if (factura === null || factura.sucursalId !== entrada.sucursalId) {
    return err("COMPROBANTE_NO_ENCONTRADO");
  }
  if (factura.tipo !== "FACTURA_T") return err("NO_ES_FACTURA_T");
  if (factura.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
  if (factura.aCuenta) return err("FACTURA_T_A_CUENTA");

  const cargos = cuenta.pendientes.filter(
    (c) => c.origen !== "CONSUMO" && c.noche !== null && noches.includes(c.noche),
  );
  if (noches.some((n) => !cargos.some((c) => c.noche === n))) return err("CARGOS_NO_PENDIENTES");

  const { netoGravado, noGravado, exento, iva } = factura;
  if (netoGravado === null || noGravado === null || exento === null || iva === null) {
    return err("NOCHES_NO_SUMAN_LA_FACTURA");
  }
  const antesDelReintegro = [netoGravado, noGravado, exento, iva].reduce(
    (suma, parte) => suma + unidades(parte),
    0n,
  );
  const deLasNoches = cargos.reduce((suma, c) => suma + unidades(c.importe), 0n);
  const diferencia = antesDelReintegro - deLasNoches;
  if ((diferencia < 0n ? -diferencia : diferencia) > TOLERANCIA_DE_CIERRE_DE_IMPORTACION) {
    return err("NOCHES_NO_SUMAN_LA_FACTURA");
  }

  await tx.facturasT.insertar(empresaId, {
    id: entrada.vinculoId,
    sucursalId: entrada.sucursalId,
    cuentaId: cuenta.cuentaId,
    estadiaId: entrada.estadiaId,
    comprobanteCargadoId: factura.id,
    huella,
    hechaPor: contexto.personaId,
    hechaEn: contexto.ahora,
    cargoIds: cargos.map((c) => c.id),
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: "FACTURA_T_VINCULADA",
    entidad: "factura_t_de_estadia",
    entidadId: entrada.vinculoId,
    antes: null,
    despues: { estadiaId: entrada.estadiaId, comprobanteCargadoId: factura.id, noches },
  });
  return ok({ vinculoId: entrada.vinculoId, yaExistia: false });
}

/** Lo que la base frena por una carrera que la lectura previa no vio. */
const POR_RESTRICCION: Readonly<Record<string, ErrorDeFacturaT>> = {
  factura_t_una_por_estadia: "ESTADIA_YA_TIENE_FACTURA_T",
  factura_t_en_una_estadia: "FACTURA_T_YA_VINCULADA",
  noche_en_factura_t_un_vigente_uk: "CARGOS_NO_PENDIENTES",
};

export async function vincularFacturaT(
  dependencias: DependenciasDeFacturaT,
  contexto: ContextoOperativo,
  entrada: EntradaDeVincularFacturaT,
): Promise<Vinculado> {
  const { personaId } = contexto;
  if (personaId === null) return err("SIN_PERMISO");
  const ids = [
    entrada.vinculoId,
    entrada.estadiaId,
    entrada.sucursalId,
    entrada.comprobanteCargadoId,
  ];
  if (!ids.every((id) => ES_UUID.test(id))) return err("IDENTIFICADOR_INVALIDO");
  const { noches } = entrada;
  if (
    noches.length === 0 ||
    noches.length > MAXIMO_DE_NOCHES ||
    new Set(noches).size !== noches.length ||
    !noches.every((n) => fechaCivilDesdeTexto(n).ok)
  ) {
    return err("SELECCION_INVALIDA");
  }
  const unIntento = () =>
    dependencias.transacciones.ejecutar({ contexto }, (tx): Promise<Vinculado> =>
      vincularEnTx(tx, dependencias.reglas, { ...contexto, personaId }, entrada),
    );
  let resultado = await unIntento();
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  if (resultado.error.tipo !== "Unicidad") return resultado;
  // El mismo pedido dos veces a la vez choca en una clave única: al repetirlo, el primero ya se ve.
  resultado = await unIntento();
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const { error } = resultado;
  return error.tipo === "Unicidad"
    ? err(POR_RESTRICCION[error.restriccion ?? ""] ?? error)
    : resultado;
}

const esMotivo = (texto: string): texto is MotivoDeQuitarFacturaT =>
  texto === "VINCULADA_POR_ERROR";

/** «Quitar la T vinculada»: no borra; anota la quita y las noches vuelven a quedar por facturar. Esto NO anula la factura en ARCA ni el comprobante cargado. */
export async function quitarFacturaT(
  dependencias: DependenciasDeFacturaT,
  contexto: ContextoOperativo,
  entrada: EntradaDeQuitarFacturaT,
): Promise<Quitado> {
  const { personaId, empresaId } = contexto;
  if (personaId === null) return err("SIN_PERMISO");
  if (!ES_UUID.test(entrada.vinculoId)) return err("IDENTIFICADOR_INVALIDO");
  const { motivo } = entrada;
  if (!esMotivo(motivo)) return err("MOTIVO_INVALIDO");
  const unIntento = () =>
    dependencias.transacciones.ejecutar({ contexto }, async (tx): Promise<Quitado> => {
      const permiso = await exigirAccion(
        dependencias.reglas,
        DECLARACIONES_DE_FACTURA_T.quitarFacturaT.accion,
        () => tx.autorizacion.delActor(contexto),
      );
      if (!permiso.ok) return permiso;
      const vinculo = await tx.facturasT.porId(empresaId, entrada.vinculoId);
      if (vinculo === null) return err("VINCULO_NO_ENCONTRADO");
      const alcance = exigirSucursal(
        await tx.autorizacion.sucursalesDelActor(contexto),
        sucursalId(vinculo.sucursalId),
      );
      if (!alcance.ok) return alcance;
      if (vinculo.quitada) return ok({ vinculoId: vinculo.id, yaEstaba: true });
      await tx.facturasT.quitar(empresaId, vinculo, {
        motivo,
        quitadaPor: personaId,
        quitadaEn: contexto.ahora,
      });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: personaId,
        accion: "FACTURA_T_QUITADA",
        entidad: "factura_t_de_estadia",
        entidadId: vinculo.id,
        antes: {
          estadiaId: vinculo.estadiaId,
          comprobanteCargadoId: vinculo.comprobanteCargadoId,
        },
        despues: { motivo },
      });
      return ok({ vinculoId: vinculo.id, yaEstaba: false });
    });
  const resultado = await unIntento();
  return !resultado.ok &&
    esErrorDePersistencia(resultado.error) &&
    resultado.error.tipo === "Unicidad"
    ? unIntento()
    : resultado;
}
