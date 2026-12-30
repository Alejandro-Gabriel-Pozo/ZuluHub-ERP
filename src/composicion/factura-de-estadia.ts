import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { hayCobrosDeLaEstadiaEnTx } from "./senas-de-la-factura-a-cuenta";
import {
  clientePropuestoEnTx,
  esExentoONoAlcanzado,
  propuestoEnLaEstadiaEnTx,
} from "./cliente-propuesto";
import { exigirAccion } from "../capacidades/permisos/exigir";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  importeATexto,
  importeDesdeTexto,
  importeCero,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { sucursalId } from "../primitivas/identificadores/marca";
import { uuidV5DeLista } from "../primitivas/identificadores/uuid-determinista";
import { huellaDeComando } from "../primitivas/libro/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { esErrorDePersistencia, type Transacciones } from "../puertos/transacciones";
import { emitirFacturaDeOrigenEnTx, puntoDeVentaId } from "../modulos/fiscal/publico";
import {
  cargosAFacturarEnTx,
  facturacionDeEstadiaEnTx,
  registrarFacturacionDeEstadiaEnTx,
} from "../modulos/reservas/publico";
import { armarLaFacturaEnTx, consumosElegidos, enOrden } from "./armado-de-la-factura-de-estadia";
import type { TxDeApp } from "./conexiones";
import { fecha } from "./noches-de-la-factura-de-estadia";
import type {
  EntradaDeFacturaDeEstadia,
  ErrorDeFacturaDeEstadia,
} from "./factura-de-estadia-tipos";
import { receptorDeEntrada } from "./entradas-de-facturacion";

/**
 * LA FACTURA DE UNA ESTADÍA (P2): noches y consumos de su cuenta, elegidos por quien factura, en UN comprobante. La composición es el único lugar donde se tocan Reservas, Ventas y Fiscal.
 * Todo en UNA transacción serializable: la factura (PENDIENTE; a ARCA no se envía nada acá), el vínculo con sus cargos (0301) y la auditoría son todo o nada.
 *  - Guard «Emitir comprobantes» primero y la sucursal en el alcance; fiscal y ventas vuelven a pedir los suyos.
 *  - La clave (`facturacionId`) es la idempotencia: repetir el mismo pedido devuelve la misma factura; la clave con otro pedido, `CLAVE_REUTILIZADA`.
 *  - Los importes salen de la CUENTA, nunca de la pantalla. Un consumo cuyo ticket no dice lo mismo que su cargo no se factura.
 *  - Dos a la vez sobre la misma cuenta se ponen en fila sobre ella; el índice de 0301 impide la noche en dos facturas. 40001 y 40P01 los reintenta la puerta de transacciones.
 * Una factura por defecto lleva todo lo pendiente (eso lo propone la pantalla); acá se factura lo que se pide.
 */

export type { EntradaDeFacturaDeEstadia, ErrorDeFacturaDeEstadia };
export type SalidaDeFacturaDeEstadia = Readonly<{
  /** `null`: las señas ya facturadas cubren todo y no hay factura (no se emite por cero). */
  comprobanteId: string | null;
  yaExistia: boolean;
}>;

export type DependenciasDeFacturaDeEstadia = Readonly<{
  transacciones: Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
}>;

type R = Resultado<SalidaDeFacturaDeEstadia, ErrorDeFacturaDeEstadia>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Fijo para siempre: de él sale el id del comprobante de cada facturación. */
const ESPACIO = "4b8f2c1d-9a37-4e65-8c0f-1d2e3f4a5b6c";
/** La noche entera o un consumo: nadie elige más que esto de una estadía. */
const MAXIMO_DE_ELEGIDOS = 1000;

const sinRepetir = (lista: readonly string[]) => new Set(lista).size === lista.length;

function validar(e: EntradaDeFacturaDeEstadia): ErrorDeFacturaDeEstadia | null {
  if (
    ![e.facturacionId, e.estadiaId, e.sucursalId, e.puntoDeVentaId].every((x) => ES_UUID.test(x))
  ) {
    return "IDENTIFICADOR_INVALIDO";
  }
  const { noches, consumos } = e;
  if (
    noches.length + consumos.length === 0 ||
    noches.length + consumos.length > MAXIMO_DE_ELEGIDOS ||
    !sinRepetir(noches) ||
    !sinRepetir(consumos) ||
    !noches.every((n) => fecha(n) !== null) ||
    !consumos.every((c) => ES_UUID.test(c)) ||
    !(e.senas === undefined || (sinRepetir(e.senas) && e.senas.every((c) => ES_UUID.test(c)))) ||
    !Object.keys(e.tiposElegidos ?? {}).every((n) => noches.includes(n)) ||
    !(
      e.receptorParteId === undefined ||
      (ES_UUID.test(e.receptorParteId) && e.condicionDeVenta.includes("CUENTA_CORRIENTE"))
    ) ||
    !(e.importeACuenta === undefined || e.receptorParteId !== undefined)
  ) {
    return "SELECCION_INVALIDA";
  }
  return null;
}

const huellaDe = (e: EntradaDeFacturaDeEstadia): string =>
  huellaDeComando(
    "FACTURAR_ESTADIA",
    [
      e.estadiaId,
      e.sucursalId,
      e.puntoDeVentaId,
      JSON.stringify(enOrden(e.receptor as Record<string, string>)),
      JSON.stringify([...e.condicionDeVenta].sort()),
      // La cuenta entra solo si viene: la huella de los pedidos ya guardados no cambia.
      ...(e.receptorParteId === undefined ? [] : [e.receptorParteId, e.importeACuenta ?? ""]),
    ],
    [
      [...e.noches].sort(),
      [...e.consumos].sort(),
      // Elegir las señas cambia la factura: es parte del pedido. Sin elegir se distingue de elegir ninguna.
      e.senas === undefined ? ["TODAS"] : ["ELEGIDAS", ...[...e.senas].sort()],
      enOrden(e.tiposElegidos).flat(),
      enOrden(e.nombresEnEstaFactura).flat(),
    ],
  );

async function enTx(
  tx: TxDeApp,
  { reglas }: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo &
    Readonly<{ personaId: NonNullable<ContextoOperativo["personaId"]> }>,
  entrada: EntradaDeFacturaDeEstadia,
): Promise<R> {
  const permiso = await exigirAccion(reglas, "comprobantes.emitir", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    sucursalId(entrada.sucursalId),
  );
  if (!alcance.ok) return alcance;

  const huella = huellaDe(entrada);
  const previa = await facturacionDeEstadiaEnTx(tx, contexto, entrada.facturacionId);
  if (previa !== null) {
    return previa.huella === huella && previa.estadiaId === entrada.estadiaId
      ? ok({ comprobanteId: previa.comprobanteId, yaExistia: true })
      : err("CLAVE_REUTILIZADA");
  }

  const cuenta = await cargosAFacturarEnTx(tx, contexto, {
    estadiaId: entrada.estadiaId,
    sucursalId: entrada.sucursalId,
  });
  if (cuenta === null) return err("ESTADIA_SIN_CUENTA");
  const consumos = consumosElegidos(cuenta, entrada.consumos);
  if (consumos === null) return err("CARGOS_NO_PENDIENTES");
  const armada = await armarLaFacturaEnTx(tx, reglas, contexto, entrada, cuenta, consumos);
  if (!armada.ok) return armada;
  const { renglones, total, descuentos, elegidas, desde, hasta } = armada.valor;
  if (renglones.length === 0 || (total.unidades <= 0n && descuentos.length === 0)) {
    return err("SIN_NADA_QUE_FACTURAR");
  }
  /** El cliente propuesto que se sacó, si se sacó: queda en la auditoría. */
  let sinElCliente: string | null = null;
  const registrar = async (comprobanteId: string | null): Promise<R> => {
    await registrarFacturacionDeEstadiaEnTx(tx, contexto, {
      id: entrada.facturacionId,
      sucursalId: entrada.sucursalId,
      cuentaId: cuenta.cuentaId,
      estadiaId: entrada.estadiaId,
      comprobanteId,
      huella,
      hechaPor: contexto.personaId,
      hechaEn: contexto.ahora,
      cargos: [
        ...elegidas.flatMap((n) =>
          n.cargoIds.map((cargoId) => ({ cargoId, origenDelTipo: n.origenDelTipo })),
        ),
        ...entrada.consumos.map((cargoId) => ({ cargoId, origenDelTipo: null })),
      ],
      // Sin factura no hay renglón: se junta por seña, en el renglón 0.
      descuentos:
        comprobanteId === null
          ? juntarPorSena(descuentos)
          : descuentos.map((d) => ({ ...d, importe: importeATexto(d.importe) })),
    });
    await tx.auditoria.registrar({
      empresaId: contexto.empresaId,
      actorPersonaId: contexto.personaId,
      accion: "ESTADIA_FACTURADA",
      entidad: "facturacion_de_estadia",
      entidadId: entrada.facturacionId,
      antes: null,
      despues: {
        estadiaId: entrada.estadiaId,
        comprobanteId,
        noches: [...entrada.noches].sort(),
        consumos: entrada.consumos.length,
        total: importeATexto(total),
        senaDescontada: juntarPorSena(descuentos).map((d) => ({
          cobroId: d.cobroId,
          importe: d.importe,
        })),
        ...(sinElCliente === null ? {} : { sinElClientePropuesto: sinElCliente }),
      },
    });
    return ok({ comprobanteId, yaExistia: false });
  };
  if (total.unidades <= 0n) return registrar(null);

  const receptor = receptorDeEntrada(entrada.receptor);
  if (!receptor.ok) return err({ codigo: "RECEPTOR_INVALIDO" });
  const cliente = await clientePropuestoEnTx(tx, contexto.empresaId, cuenta.clienteParteId);
  // Sacar al cliente propuesto se confirma (la pantalla pregunta antes) y queda en la auditoría quién lo hizo.
  const propuesto = await propuestoEnLaEstadiaEnTx(tx, contexto, entrada.estadiaId, cliente);
  if (propuesto !== null && receptor.valor.documento.tipo === "SIN_IDENTIFICAR") {
    if (entrada.sinElClientePropuesto !== true) return err({ codigo: "RECEPTOR_INVALIDO" });
    sinElCliente = cuenta.clienteParteId;
  }
  let importeACuenta: Importe | undefined;
  if (entrada.importeACuenta !== undefined) {
    const estadia = { estadiaId: entrada.estadiaId, sucursalId: entrada.sucursalId };
    if (await hayCobrosDeLaEstadiaEnTx(tx, contexto, estadia)) {
      return err({ codigo: "IMPORTE_A_CUENTA_INVALIDO" });
    }
    try {
      importeACuenta = importeDesdeTexto(ARS, entrada.importeACuenta);
    } catch {
      return err({ codigo: "IMPORTE_A_CUENTA_INVALIDO" });
    }
  }
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new RangeError(`no hay fecha de hoy: ${hoy.error}`);
  const emitida = await emitirFacturaDeOrigenEnTx(
    tx,
    contexto,
    {
      origen: { tipo: "ESTADIA", id: entrada.facturacionId },
      comprobanteId: uuidV5DeLista(ESPACIO, ["factura-de-estadia", entrada.facturacionId]),
      puntoDeVentaId: puntoDeVentaId(entrada.puntoDeVentaId),
      sucursalEsperadaId: sucursalId(entrada.sucursalId),
      receptor: receptor.valor,
      condicionDeVenta: entrada.condicionDeVenta,
      renglones,
      totalEsperado: total,
      servicio: { desde, hasta, vencimientoDePago: hoy.valor },
      incluyeProductos: consumos.length > 0,
      totalDeLaOperacion: importeDesdeTexto(ARS, cuenta.totalDeLaEstadia),
      clienteExentoONoAlcanzado: esExentoONoAlcanzado(cliente),
      ...(entrada.receptorParteId === undefined
        ? {}
        : { receptorParteId: entrada.receptorParteId }),
      ...(importeACuenta === undefined ? {} : { importeACuenta }),
    },
    reglas,
  );
  if (!emitida.ok) return emitida;
  return registrar(emitida.valor.comprobanteId);
}

/** Un descuento por seña, sin renglón. */
function juntarPorSena(
  descuentos: readonly Readonly<{ cobroId: string; importe: Importe }>[],
): { cobroId: string; posicion: number; importe: string }[] {
  const porCobro = new Map<string, Importe>();
  for (const d of descuentos) {
    porCobro.set(d.cobroId, sumar(porCobro.get(d.cobroId) ?? importeCero(ARS), d.importe));
  }
  return [...porCobro].map(([cobroId, importe]) => ({
    cobroId,
    posicion: 0,
    importe: importeATexto(importe),
  }));
}

export async function emitirFacturaDeEstadia(
  dependencias: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: EntradaDeFacturaDeEstadia,
): Promise<R> {
  const { personaId } = contexto;
  if (personaId === null) throw new RangeError("facturar una estadía exige una persona");
  const invalida = validar(entrada);
  if (invalida !== null) return err(invalida);
  const unIntento = () =>
    dependencias.transacciones.ejecutar({ contexto }, (tx): Promise<R> =>
      enTx(tx, dependencias, { ...contexto, personaId }, entrada),
    );
  let resultado = await unIntento();
  // El mismo pedido dos veces a la vez choca en una clave única: al repetirlo, la primera ya se ve.
  if (
    !resultado.ok &&
    esErrorDePersistencia(resultado.error) &&
    resultado.error.tipo === "Unicidad"
  ) {
    if (resultado.error.restriccion === "cargo_facturado_un_vigente_uk") {
      return err("CARGOS_NO_PENDIENTES");
    }
    resultado = await unIntento();
  }
  return resultado;
}
