import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { PrecioUnitario } from "../../../primitivas/dinero/precio-unitario";
import { lineaEsACero } from "../dominio/cortesia";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import type { PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDeNegocio } from "../../../primitivas/tiempo/fecha-de-negocio";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { esErrorDePersistencia } from "../../../puertos/transacciones";
import { jornadaDeSucursal } from "../../cierre/publico";
import { cargarEstadosDeLaEmpresa, datosDeJornada } from "../../empresas/publico";
import { esUuid } from "../dominio/identificadores";
import { ERRORES_DE_VENTAS_POR_RESTRICCION } from "../persistencia/restricciones";
import type { TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";
import type { CuentaCorrienteDeVentas } from "./puertos-de-cuenta-corriente";
import type { StockDeVentas } from "./puertos-de-stock";
import type { CuentaDeEstadiaDeVentas } from "./puertos-de-habitacion";

type R<S> = Resultado<S, ErrorDeVentas>;

/**
 * Traducción de las restricciones de la base a errores de negocio (ADR-004). Una restricción sin error de negocio (`NO_TRADUCIDA`) o que
 * no figura sale como el `ErrorDePersistencia` tipado que ya es: nunca se traga ni se disfraza. Si la que falló no es de ventas y hay stock
 * cableado, se le pregunta a stock si es suya (una carrera por el único de origen, o el control de existencia negativa que la base repite al
 * confirmar): sale como `STOCK_FALLIDO` con el error de stock.
 */
export function traducir<T>(resultado: R<T>, stock?: Pick<StockDeVentas, "traducirFalla">): R<T> {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const error = resultado.error;
  if (
    (error.tipo !== "Unicidad" && error.tipo !== "Referencia" && error.tipo !== "Check") ||
    error.restriccion === null
  ) {
    return resultado;
  }
  if (!Object.hasOwn(ERRORES_DE_VENTAS_POR_RESTRICCION, error.restriccion)) {
    const deStock = stock?.traducirFalla(error) ?? null;
    return deStock === null ? resultado : err({ error: "STOCK_FALLIDO", causa: deStock });
  }
  const codigo = ERRORES_DE_VENTAS_POR_RESTRICCION[error.restriccion];
  if (codigo === undefined || codigo === "NO_TRADUCIDA") return resultado;
  return err(codigo as ErrorDeVentas);
}

/**
 * Lo previo común a todo comando, en el orden de siempre (E4 §3.4): el guard con la(s) acción(es) que declara (la persona y los módulos se
 * leen dentro de la transacción, sin caché), que la empresa opere y la persona del contexto (sin persona no hay quién deje constancia:
 * `SIN_PERMISO`, como en el cierre). Nada viene del frontend.
 */
export async function prepararComando(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  acciones: readonly [ClaveAccion, ...ClaveAccion[]],
): Promise<Resultado<PersonaId, MotivoDeRechazo | EmpresaNoOpera>> {
  const permiso = await exigirAcciones(reglas, acciones, () => tx.autorizacion.delActor(contexto));
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  return contexto.personaId === null ? err("SIN_PERMISO") : ok(contexto.personaId);
}

/** El alcance de sucursales de quien pide: el operador solo opera en las suyas (INTEGRIDAD, no un control: lo decide el servidor). */
export async function exigirAlcance(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  sucursal: SucursalId,
): Promise<Resultado<null, ErrorDeAlcance>> {
  return exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), sucursal);
}

/**
 * La fecha de negocio POR RELOJ de este instante en esa sucursal (zona de la empresa y hora de corte): la jornada en que cae la
 * operación (E4 §3.2 y §3.15). Una zona u hora de corte inválidas son una configuración rota (la base las valida al guardarlas): se frena
 * con un error claro y no se vende en una jornada inventada.
 */
export async function jornadaPorReloj(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  sucursal: SucursalId,
): Promise<Resultado<FechaCivil, "SUCURSAL_NO_ENCONTRADA">> {
  const datos = await datosDeJornada(tx, sucursal);
  if (!datos.ok) return datos;
  const fecha = fechaDeNegocio(contexto.ahora, datos.valor.zonaHoraria, datos.valor.horaDeCorte);
  if (!fecha.ok) throw new Error(`la sucursal ${sucursal} no se puede fechar: ${fecha.error}`);
  return ok(fecha.valor);
}

/**
 * La jornada de la sucursal tiene que estar ABIERTA para abrir cuentas, agregar líneas y cerrar (E4 §3.15): se toma con `FOR SHARE` hasta
 * el fin de la transacción, así que iniciar la auditoría a la vez espera o se rechaza esta operación; nunca queda un ticket en una
 * jornada que ya se está cerrando. `JORNADA_EN_AUDITORIA` y `JORNADA_CERRADA` salen ANTES de escribir nada de ventas.
 */
export async function exigirJornadaAbierta(
  tx: TxDeVentas,
  contexto: ContextoOperativo,
  sucursal: SucursalId,
  /** La jornada de la sesión de caja (venta y cobro en un paso, §3.15); sin ella, la del reloj. */
  jornada?: FechaCivil,
): Promise<R<null>> {
  const fecha = jornada === undefined ? await jornadaPorReloj(tx, contexto, sucursal) : ok(jornada);
  if (!fecha.ok) return fecha;
  return jornadaDeSucursal.asegurarAbiertaEnTx(tx, contexto.empresaId, sucursal, fecha.valor);
}

/**
 * Lo que cambia cuando abrir, agregar y cerrar corren DENTRO de `venderYCobrar` (E4 §3.7): la jornada que se mira es la de la sesión de caja y
 * el ticket toma su fecha de esa sesión. Sin opciones (el salón y `cerrarCuenta` suelto) rige el reloj. `stock` no cambia con la venta: es
 * lo que cada caso de uso toma de sus dependencias para pasárselo a agregar y cerrar.
 */
export type OpcionesDeLaVenta = Readonly<{
  jornada?: FechaCivil | undefined;
  sesionDeCajaId?: string | undefined;
  /** El puerto de stock (E5-T12): quien llama lo pasa de sus dependencias; sin él, ninguna línea controla stock y el cierre no descuenta nada. */
  stock?: StockDeVentas<TxDeVentas> | undefined;
  /** El puerto de la cuenta corriente (CC-2): quien llama lo pasa de sus dependencias; sin él, cerrar a nombre de un cliente se rechaza. */
  cuentaCorriente?: CuentaCorrienteDeVentas<TxDeVentas> | undefined;
  /** El puerto de la cuenta de la estadía: sin él, cerrar a una habitación se rechaza. */
  cuentaDeEstadia?: CuentaDeEstadiaDeVentas<TxDeVentas> | undefined;
  /** ¿Quien vende puede escribir un precio? (`autorizacionDePrecioAbierto`). Sin pasarlo, ningún precio abierto entra (denegar por defecto). */
  autorizarPrecioAbierto?: (() => Promise<Resultado<unknown, MotivoDeRechazo>>) | undefined;
  /** ¿Quien vende puede regalar? (`autorizacionDeCortesia`). Sin pasarlo, ninguna línea a $0 entra (denegar por defecto). */
  autorizarCortesia?: (() => Promise<Resultado<unknown, MotivoDeRechazo>>) | undefined;
  /** Solo cargando a la habitación y con `estadias.cambiar_importe_al_cargar` ya verificado (DEC-VEN-196). Sin pasarlo, ningún precio de catálogo se reemplaza (denegar por defecto). */
  cambioDeImporte?: Readonly<{ estadiaId: string }> | undefined;
  /** El precio lo decide el servidor (cobro de una cuota de abono, `venderConPrecioFijadoEnTx`). No hay forma de mandarlo desde un pedido. */
  precioFijado?: PrecioUnitario | undefined;
}>;

/** Una línea a $0 es una cortesía y exige `cortesias.dar` (dueño, 17/12 y 29/12/2026, DEC-VEN-182). Se consulta solo si el precio es cero. */
export const autorizacionDeCortesia =
  (
    tx: Readonly<{ autorizacion: TxDeVentas["autorizacion"] }>,
    contexto: ContextoOperativo,
    reglas: ReglasDeEmpresa,
  ) =>
  () =>
    exigirAcciones(reglas, ["cortesias.dar"], () => tx.autorizacion.delActor(contexto));

/** La barrera de toda alta de línea: la llaman `agregarLineaEnTx` y la del combo, antes de reservar la posición. */
export async function exigirPermisoSiEsCortesia(
  precioUnitario: PrecioUnitario,
  opciones: OpcionesDeLaVenta,
): Promise<Resultado<null, MotivoDeRechazo | "SIN_PERMISO_DE_CORTESIA">> {
  if (!lineaEsACero(precioUnitario)) return ok(null);
  if (opciones.autorizarCortesia === undefined) return err("SIN_PERMISO_DE_CORTESIA");
  const permitido = await opciones.autorizarCortesia();
  if (permitido.ok) return ok(null);
  return permitido.error === "SIN_PERMISO" ? err("SIN_PERMISO_DE_CORTESIA") : permitido;
}

/**
 * Vender un producto sin precio escribiendo el importe es ponerle precio: exige `productos.cambiar_precio` (gerente y administrador de fábrica, delegable; dueño, 14/11/2026 y 29/12/2026,
 * DEC-VEN-187). Se consulta solo si el pedido trae un precio.
 */
export const autorizacionDePrecioAbierto =
  (
    tx: Readonly<{ autorizacion: TxDeVentas["autorizacion"] }>,
    contexto: ContextoOperativo,
    reglas: ReglasDeEmpresa,
  ) =>
  () =>
    exigirAcciones(reglas, ["productos.cambiar_precio"], () => tx.autorizacion.delActor(contexto));

/** Un uuid que manda la aplicación: lo demás nunca puede ser el id de nada. */
export function exigirUuid(...ids: readonly string[]): Resultado<null, "IDENTIFICADOR_INVALIDO"> {
  return ids.every(esUuid) ? ok(null) : err("IDENTIFICADOR_INVALIDO");
}

/** Lista de permitidos de la clave de idempotencia: la genera la pantalla por intento (`^[A-Za-z0-9_-]{16,128}$`). */
const FORMA_DE_LA_CLAVE = /^[A-Za-z0-9_-]{16,128}$/;
export function exigirClave(clave: string): Resultado<null, "CLAVE_INVALIDA"> {
  return FORMA_DE_LA_CLAVE.test(clave) ? ok(null) : err("CLAVE_INVALIDA");
}
