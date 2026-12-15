import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeAJson,
  importeATexto,
  importeCero,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { exigirClave } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import {
  ERRORES_DEL_LIBRO,
  traducirErroresDelLibro,
  cargosAbiertos,
  conSigno,
  distribuirPorCentroDeCosto,
  imputarEnTx,
  registrarAsientoEnTx,
  type AsientoGuardado,
  type CargoAbierto,
  type ErrorDelLibro,
  type Reparto,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  CLASE_DE_LA_COBRANZA_A_CUENTA,
  CLASE_DEL_CREDITO_A_FAVOR,
  ORDEN_DE_LA_COBRANZA,
  ORDEN_DEL_EXCEDENTE,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  claveDeLaImputacionDeLaCobranzaACuenta,
  claveDelAsientoDeLaCobranza,
  claveDelIngresoDeLaCobranza,
  repartirLaCobranza,
} from "../dominio/cobranza-a-cuenta";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import type { TxDeCuentaCorriente } from "./contrato";
import { DECLARACIONES_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";
import type {
  CajaParaCuentaCorriente,
  CobroDeLaCobranza,
  CodigoDeCajaParaCuentaCorriente,
} from "./puertos-de-caja";

/** La transacción de la cobranza a cuenta: la de la cuenta corriente más el libro entero (escribe asientos e imputaciones). La arma la composición con la conexión de la app. */
export type TxDeCobranzaACuenta = TxDeCuentaCorriente & TxDeSaldos;

export type DependenciasDeCobranzaACuenta<Tx extends TxDeCobranzaACuenta> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  caja: CajaParaCuentaCorriente<Tx>;
}>;

export type EntradaDeCobrarACuenta = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, corte de red) no cobra dos veces. */
  claveDeIdempotencia: string;
  /** El cliente (una parte identificada con rol de cliente). */
  clienteId: string;
  /** La caja abierta donde entra la plata; la sucursal sale de la caja. */
  cajaId: string;
  /** De 1 a 50 cobros, uno por medio (las reglas de Caja). */
  cobros: readonly CobroDeLaCobranza[];
}>;

export type SalidaDeCobrarACuenta = Readonly<{
  /** El ingreso de dinero de Caja: el origen de los asientos y lo que identifica a la cobranza para anularla. */
  ingresoId: string;
  total: ImporteJson;
  /** Cuánto se imputó a la deuda y a qué cargos, lo más antiguo primero. */
  imputado: ImporteJson;
  imputaciones: readonly Readonly<{ cargoId: string; importe: ImporteJson }>[];
  /** Lo que quedó a favor del cliente (cero si no sobró). */
  aFavor: ImporteJson;
  yaExistia: boolean;
}>;

type ErrorPropio =
  | CodigoDeCajaParaCuentaCorriente
  | ErrorDelLibro
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "CLIENTE_NO_ENCONTRADO"
  /** CC-015 del dueño: sin cliente identificado (un atajo, uno inactivo o anonimizado, o sin rol de cliente) no hay saldo a favor. */
  | "CLIENTE_NO_IDENTIFICADO"
  /** Espejo de DEC-COM-040: el cliente debe algo en una sucursal que quien cobra no ve: «lo más antiguo» no se puede decidir. */
  | "DEUDA_FUERA_DE_ALCANCE";

export type ErrorAlCobrarACuenta =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/**
 * Cobrar a cuenta (T1b; brief PR-CCB-1 §3.1; CC-010 del dueño a 015; DEC-CCL-011 y 012): un cliente identificado paga cualquier importe, sin ticket. En UNA transacción serializable:
 *  1. el guard `cuenta_corriente.cobrar_a_cuenta` y además `ingresos_de_dinero.registrar` de Caja (P-V3-3: rigen los permisos de Caja), la empresa opera y la persona;
 *  2. el cliente: existe en la empresa, está ACTIVO, no es un atajo y tiene el rol de cliente activo (si no, `CLIENTE_NO_IDENTIFICADO`); la ficha de cuenta NO hace falta (suspender no impide
 *     cobrarle y a uno sin deuda se le puede cobrar para que quede a favor, CC-015 del dueño);
 *  3. el ingreso de dinero en Caja por el puerto (turno abierto, medios, piso, idempotencia: las reglas de Caja), con la clave derivada del pedido; si ya existía, se devuelve lo hecho;
 *  4. los cargos abiertos del cliente LEÍDOS en esta transacción serializable (dos cobranzas a la vez del mismo cliente: una aborta con 40001 y el reintento ve a la otra; los topes de la
 *     imputación los repite la base): si alguno es de una sucursal fuera del alcance de quien cobra, se rechaza;
 *  5. el reparto puro (`repartirLaCobranza`, lo más antiguo primero) y los asientos con el origen del ingreso: COBRANZA (−, orden 1) por lo imputado, imputada a esos cargos, y
 *     CREDITO_A_FAVOR (−, orden 2, sin vencimiento) por el excedente;
 *  6. la auditoría `COBRANZA_A_CUENTA_REGISTRADA`. Todo o nada.
 */
export function armarCobrarACuenta<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  return async function cobrarACuenta(
    contexto: ContextoOperativo,
    entrada: EntradaDeCobrarACuenta,
  ): Promise<Resultado<SalidaDeCobrarACuenta, ErrorAlCobrarACuenta>> {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<
                SalidaDeCobrarACuenta,
                ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
              >
            > => {
              const previo = await prepararCaso(
                tx,
                contexto,
                d.reglas,
                DECLARACIONES_DE_COBRANZA_A_CUENTA.cobrarACuenta.accion,
              );
              if (!previo.ok) return previo;
              const deCaja = await exigirAccion(d.reglas, "ingresos_de_dinero.registrar", () =>
                tx.autorizacion.delActor(contexto),
              );
              if (!deCaja.ok) return deCaja;
              const persona = previo.valor.persona;
              const clave = exigirClave(entrada.claveDeIdempotencia);
              if (!clave.ok) return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
              const cliente = await clienteIdentificado(tx, contexto, entrada.clienteId);
              if (!cliente.ok) return cliente;

              const ingreso = await d.caja.registrarIngresoEnTx(tx, contexto, persona, {
                clave: claveDelIngresoDeLaCobranza(clave.valor),
                cajaId: entrada.cajaId,
                terceroNombre: cliente.valor.nombre,
                cobros: entrada.cobros,
              });
              if (!ingreso.ok) return ingreso;
              const { ingresoId, total } = ingreso.valor;
              if (ingreso.valor.yaExistia) {
                return lohecho(tx, contexto, ingresoId, total, entrada.clienteId);
              }

              // Los cargos abiertos, leídos AHORA (serializable) y dentro del alcance de quien cobra.
              const hoy = hoyEnArgentina(contexto.ahora);
              if (!hoy.ok)
                throw new Error("invariante rota: el reloj del contexto no da una fecha");
              const abiertos = await cargosAbiertos(
                tx,
                contexto,
                entrada.clienteId,
                "A_COBRAR",
                hoy.valor,
              );
              const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
              const cargos: CargoAbierto[] = [];
              const distribuciones = new Map<string, readonly Reparto[]>();
              for (const a of abiertos) {
                const distribucion = await tx.asientos.distribucionDe(
                  contexto.empresaId,
                  a.asientoId,
                );
                for (const r of distribucion) {
                  if (
                    r.centroDeCosto !== null &&
                    !exigirSucursal(alcance, sucursalId(r.centroDeCosto)).ok
                  ) {
                    return err("DEUDA_FUERA_DE_ALCANCE");
                  }
                }
                distribuciones.set(a.asientoId, distribucion);
                cargos.push({
                  id: a.asientoId,
                  venceEl: a.venceEl,
                  registradoEn: a.registradoEn,
                  pendiente: a.pendiente,
                });
              }
              const reparto = repartirLaCobranza(total, cargos);
              if (!reparto.ok) return reparto;
              const { imputaciones, imputado, excedente } = reparto.valor;

              if (imputado.unidades > 0n) {
                // La distribución de la cobranza: la de cada cargo, por lo que se le imputa (un cargo de ticket tiene un solo centro, su sucursal).
                const renglones: Reparto[] = [];
                for (const i of imputaciones) {
                  const pendientePorCentro = (distribuciones.get(i.cargoId) ?? []).map((r) => ({
                    centroDeCosto: r.centroDeCosto,
                    pendiente: r.importe,
                  }));
                  const parte = distribuirPorCentroDeCosto({
                    importe: i.importe,
                    imputaciones: [],
                    pendientePorCentro,
                  });
                  if (!parte.ok) return err("DISTRIBUCION_INVALIDA");
                  renglones.push(...parte.valor);
                }
                const juntos = distribuirPorCentroDeCosto({
                  importe: imputado,
                  imputaciones: renglones,
                  pendientePorCentro: [],
                });
                if (!juntos.ok) return err("DISTRIBUCION_INVALIDA");
                const cobranza = await registrarAsientoEnTx(tx, contexto, {
                  parteId: entrada.clienteId,
                  sentido: "A_COBRAR",
                  clase: CLASE_DE_LA_COBRANZA_A_CUENTA,
                  importe: negativo(imputado),
                  origen: {
                    tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA,
                    id: ingresoId,
                    orden: ORDEN_DE_LA_COBRANZA,
                  },
                  clave: claveDelAsientoDeLaCobranza(ingresoId, ORDEN_DE_LA_COBRANZA),
                  hechoEn: contexto.ahora,
                  distribucion: conSigno(juntos.valor, "-"),
                });
                if (!cobranza.ok) return cobranza;
                const imputada = await imputarEnTx(tx, contexto, {
                  saldanteId: cobranza.valor.asientoId,
                  repartos: imputaciones.map((i) => ({ saldadoId: i.cargoId, importe: i.importe })),
                  clave: claveDeLaImputacionDeLaCobranzaACuenta(ingresoId),
                });
                if (!imputada.ok) return imputada;
              }
              if (excedente.unidades > 0n) {
                const credito = await registrarAsientoEnTx(tx, contexto, {
                  parteId: entrada.clienteId,
                  sentido: "A_COBRAR",
                  clase: CLASE_DEL_CREDITO_A_FAVOR,
                  importe: negativo(excedente),
                  origen: {
                    tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA,
                    id: ingresoId,
                    orden: ORDEN_DEL_EXCEDENTE,
                  },
                  clave: claveDelAsientoDeLaCobranza(ingresoId, ORDEN_DEL_EXCEDENTE),
                  hechoEn: contexto.ahora,
                  distribucion: [
                    { centroDeCosto: ingreso.valor.sucursalId, importe: negativo(excedente) },
                  ],
                });
                if (!credito.ok) return credito;
              }
              await tx.auditoria.registrar({
                empresaId: contexto.empresaId,
                actorPersonaId: persona,
                entidad: "cobranza_a_cuenta",
                entidadId: ingresoId,
                accion: "COBRANZA_A_CUENTA_REGISTRADA",
                despues: {
                  clienteId: entrada.clienteId,
                  total: importeATexto(total),
                  imputado: importeATexto(imputado),
                  aFavor: importeATexto(excedente),
                  cargos: imputaciones.length,
                },
              });
              return ok({
                ingresoId,
                total: importeAJson(total),
                imputado: importeAJson(imputado),
                imputaciones: imputaciones.map((i) => ({
                  cargoId: i.cargoId,
                  importe: importeAJson(i.importe),
                })),
                aFavor: importeAJson(excedente),
                yaExistia: false,
              });
            },
          ),
        UNICAS_DE_LA_COBRANZA,
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}

/**
 * Dos pedidos con la misma clave a la vez (el doble clic) chocan en una restricción única del ingreso, de un movimiento o de un asiento en vez de verse como conflicto de serialización: se vuelve
 * a correr el caso UNA vez y ahora ve lo hecho (`yaExistia`).
 */
export const UNICAS_DE_LA_COBRANZA = [
  "movimiento_de_dinero_clave_uk",
  "movimiento_caja_clave_uk",
  "asiento_de_saldo_clave_uk",
  "asiento_de_saldo_origen_uk",
  "asiento_de_saldo_anula_uk",
  "imputacion_de_saldo_clave_uk",
] as const;

const negativo = (importe: Importe): Importe => ({ ...importe, unidades: -importe.unidades });

/**
 * El cliente de la cobranza (CC-015 del dueño): existe en la empresa (si no, `CLIENTE_NO_ENCONTRADO`: otra empresa es inexistente), está activo, no es un atajo y tiene el rol de cliente activo
 * (si no, `CLIENTE_NO_IDENTIFICADO`). Devuelve el nombre con que Caja anota quién pagó.
 */
async function clienteIdentificado(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  clienteId: string,
): Promise<
  Resultado<Readonly<{ nombre: string }>, "CLIENTE_NO_ENCONTRADO" | "CLIENTE_NO_IDENTIFICADO">
> {
  if (!esUuidCanonico(clienteId)) return err("CLIENTE_NO_ENCONTRADO");
  const parte = await tx.partes.obtener(contexto.empresaId, clienteId);
  if (parte === null) return err("CLIENTE_NO_ENCONTRADO");
  if (parte.estado !== "ACTIVA" || parte.esAtajo || parte.nombre === null) {
    return err("CLIENTE_NO_IDENTIFICADO");
  }
  const roles = await tx.partes.rolesDe(contexto.empresaId, [clienteId]);
  if (!roles.some((r) => r.rol === "CUSTOMER" && r.activo)) return err("CLIENTE_NO_IDENTIFICADO");
  const nombre = parte.apellido === null ? parte.nombre : `${parte.nombre} ${parte.apellido}`;
  return ok({ nombre });
}

/** La repetición: los asientos del ingreso dicen qué se hizo. Si son de otro cliente, la clave se usó para otro pedido. */
async function lohecho(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  ingresoId: string,
  total: Importe,
  clienteId: string,
): Promise<Resultado<SalidaDeCobrarACuenta, "CLAVE_REUTILIZADA">> {
  const asientos = await asientosDeLaCobranza(tx, contexto, ingresoId);
  if (asientos.cobranza === null && asientos.credito === null) {
    throw new Error("invariante rota: un ingreso de cobranza sin sus asientos");
  }
  for (const a of [asientos.cobranza, asientos.credito]) {
    if (a !== null && a.parteId !== clienteId) return err("CLAVE_REUTILIZADA");
  }
  const cero = importeCero(ARS);
  const positivo = (a: AsientoGuardado | null): Importe =>
    a === null ? cero : { ...a.importe, unidades: -a.importe.unidades };
  const imputaciones =
    asientos.cobranza === null
      ? []
      : (await tx.imputaciones.paresVigentesDe(contexto.empresaId, asientos.cobranza.id)).filter(
          (p) => p.saldanteId === asientos.cobranza?.id,
        );
  return ok({
    ingresoId,
    total: importeAJson(total),
    imputado: importeAJson(positivo(asientos.cobranza)),
    imputaciones: imputaciones.map((i) => ({
      cargoId: i.saldadoId,
      importe: importeAJson(i.importe),
    })),
    aFavor: importeAJson(positivo(asientos.credito)),
    yaExistia: true,
  });
}

/** Los dos asientos ORIGINALES de una cobranza a cuenta (orden 1 y 2), si existen. */
export async function asientosDeLaCobranza(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  ingresoId: string,
): Promise<Readonly<{ cobranza: AsientoGuardado | null; credito: AsientoGuardado | null }>> {
  return {
    cobranza: await tx.asientos.porOrigen(
      contexto.empresaId,
      ORIGEN_DE_LA_COBRANZA_A_CUENTA,
      ingresoId,
      ORDEN_DE_LA_COBRANZA,
    ),
    credito: await tx.asientos.porOrigen(
      contexto.empresaId,
      ORIGEN_DE_LA_COBRANZA_A_CUENTA,
      ingresoId,
      ORDEN_DEL_EXCEDENTE,
    ),
  };
}
