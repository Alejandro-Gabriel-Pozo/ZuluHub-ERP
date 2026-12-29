import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAccion } from "../capacidades/permisos/exigir";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../contexto/contexto";
import { importeATexto, importeCero, importeDesdeTexto, sumar } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { sucursalId } from "../primitivas/identificadores/marca";
import { uuidV5DeLista } from "../primitivas/identificadores/uuid-determinista";
import { huellaDeComando } from "../primitivas/libro/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  fechaCivilDesdeTexto,
  sumarDiasCiviles,
  type FechaCivil,
} from "../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { nombreDeTipoDeHabitacionDesdeTexto } from "../primitivas/texto/nombre-de-tipo-de-habitacion";
import { esErrorDePersistencia, type Transacciones } from "../puertos/transacciones";
import {
  emitirFacturaDeOrigenEnTx,
  LIMITES_DE_COMPROBANTE,
  puntoDeVentaId,
  renglonesDeAlojamiento,
  type NocheDeAlojamiento,
  type RenglonDeOrigen,
} from "../modulos/fiscal/publico";
import {
  cargosAFacturarEnTx,
  facturacionDeEstadiaEnTx,
  habitacionPorNocheEnTx,
  registrarFacturacionDeEstadiaEnTx,
  type CargosAFacturar,
  type OrigenDelTipoFacturado,
} from "../modulos/reservas/publico";
import { renglonesDeTicketsCargadosEnTx } from "../modulos/ventas/publico";
import type { TxDeApp } from "./conexiones";
import { receptorDeEntrada } from "./entradas-de-facturacion";
import { aRenglonDeOrigen } from "./facturacion-de-tickets";

/**
 * LA FACTURA DE UNA ESTADÍA (P2): noches y consumos de su cuenta, elegidos por quien factura, en UN comprobante. La composición es el único lugar donde se tocan Reservas, Ventas y Fiscal.
 * Todo en UNA transacción serializable: la factura (PENDIENTE; a ARCA no se envía nada acá), el vínculo con sus cargos (0301) y la auditoría son todo o nada.
 *  - Guard «Emitir comprobantes» primero y la sucursal en el alcance; fiscal y ventas vuelven a pedir los suyos.
 *  - La clave (`facturacionId`) es la idempotencia: repetir el mismo pedido devuelve la misma factura; la clave con otro pedido, `CLAVE_REUTILIZADA`.
 *  - Los importes salen de la CUENTA, nunca de la pantalla. Un consumo cuyo ticket no dice lo mismo que su cargo no se factura.
 *  - Dos a la vez sobre la misma cuenta se ponen en fila sobre ella; el índice de 0301 impide la noche en dos facturas. 40001 y 40P01 los reintenta la puerta de transacciones.
 * Una factura por defecto lleva todo lo pendiente (eso lo propone la pantalla); acá se factura lo que se pide.
 */

/** Las noches se eligen por fecha (la noche entera: alojamiento y lo que trae); los consumos, por su cargo. */
export type EntradaDeFacturaDeEstadia = Readonly<{
  facturacionId: string;
  estadiaId: string;
  sucursalId: string;
  puntoDeVentaId: string;
  receptor: Readonly<Record<string, unknown>>;
  condicionDeVenta: readonly string[];
  noches: readonly string[];
  consumos: readonly string[];
  /** El tipo que eligió quien factura para una noche (`AAAA-MM-DD` → nombre). */
  tiposElegidos?: Readonly<Record<string, string>>;
  /** Para ESTA factura: el nombre acortado a mano de un tipo (nombre completo → como sale). */
  nombresEnEstaFactura?: Readonly<Record<string, string>>;
}>;

export type SalidaDeFacturaDeEstadia = Readonly<{
  comprobanteId: string;
  yaExistia: boolean;
}>;

export type ErrorDeFacturaDeEstadia =
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "SELECCION_INVALIDA"
  | "ESTADIA_SIN_CUENTA"
  /** Alguna noche o consumo elegido no está pendiente: ya facturado, anulado o inexistente. */
  | "CARGOS_NO_PENDIENTES"
  | "CONSUMO_NO_COINCIDE"
  | "NOMBRE_DEL_TIPO_INVALIDO"
  | "SIN_NADA_QUE_FACTURAR"
  | "DATO_DE_FACTURA_INVALIDO"
  /** Los errores de fiscal, ventas, el guard y los renglones de alojamiento, tal cual. */
  | Readonly<Record<string, unknown>>
  | (string & {});

export type DependenciasDeFacturaDeEstadia = Readonly<{
  transacciones: Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
}>;

type R = Resultado<SalidaDeFacturaDeEstadia, ErrorDeFacturaDeEstadia>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Fijo para siempre: de él sale el id del comprobante de cada facturación. */
const ESPACIO = "4b8f2c1d-9a37-4e65-8c0f-1d2e3f4a5b6c";
const INCLUIDAS: ReadonlySet<string | null> = new Set(["INCLUIDO", "MENOR_INCLUIDO"]);
/** La noche entera o un consumo: nadie elige más que esto de una estadía. */
const MAXIMO_DE_ELEGIDOS = 1000;

const fecha = (texto: string): FechaCivil | null => {
  const r = fechaCivilDesdeTexto(texto);
  return r.ok ? r.valor : null;
};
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
    !Object.keys(e.tiposElegidos ?? {}).every((n) => noches.includes(n))
  ) {
    return "SELECCION_INVALIDA";
  }
  return null;
}

const enOrden = (registro: Readonly<Record<string, string>> | undefined) =>
  Object.entries(registro ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));

const huellaDe = (e: EntradaDeFacturaDeEstadia): string =>
  huellaDeComando(
    "FACTURAR_ESTADIA",
    [
      e.estadiaId,
      e.sucursalId,
      e.puntoDeVentaId,
      JSON.stringify(enOrden(e.receptor as Record<string, string>)),
      JSON.stringify([...e.condicionDeVenta].sort()),
    ],
    [
      [...e.noches].sort(),
      [...e.consumos].sort(),
      enOrden(e.tiposElegidos).flat(),
      enOrden(e.nombresEnEstaFactura).flat(),
    ],
  );

type NocheElegida = Readonly<{
  noche: string;
  origenDelTipo: OrigenDelTipoFacturado;
  cargoIds: readonly string[];
}>;

/** Las noches elegidas, armadas como las pide fiscal, con los productos de la cuenta y la habitación de cada una. */
async function armarNoches(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  entrada: EntradaDeFacturaDeEstadia,
  cuenta: CargosAFacturar,
): Promise<
  Resultado<
    Readonly<{ noches: readonly NocheDeAlojamiento[]; elegidas: readonly NocheElegida[] }>,
    ErrorDeFacturaDeEstadia
  >
> {
  const fechas = [...entrada.noches].sort();
  const habitaciones = await habitacionPorNocheEnTx(tx, contexto, {
    estadiaId: entrada.estadiaId,
    sucursalId: entrada.sucursalId,
    noches: fechas,
  });
  if (habitaciones === null) return err("ESTADIA_SIN_CUENTA");
  const noches: NocheDeAlojamiento[] = [];
  const elegidas: NocheElegida[] = [];
  for (const [indice, noche] of fechas.entries()) {
    const cargos = cuenta.pendientes.filter((c) => c.origen !== "CONSUMO" && c.noche === noche);
    const dia = fecha(noche);
    if (cargos.length === 0 || dia === null) return err("CARGOS_NO_PENDIENTES");
    let elegido: string | null = null;
    const escrito = entrada.tiposElegidos?.[noche];
    if (escrito !== undefined) {
      const nombre = nombreDeTipoDeHabitacionDesdeTexto(escrito);
      if (!nombre.ok) return err("NOMBRE_DEL_TIPO_INVALIDO");
      elegido = nombre.valor;
    }
    const conceptos = [];
    for (const c of cargos) {
      const producto =
        c.productoId === null
          ? null
          : await tx.productos.obtener(contexto.empresaId, c.productoId as never);
      if (producto === null) return err("DATO_DE_FACTURA_INVALIDO");
      conceptos.push({
        nombre: producto.nombre,
        importe: importeDesdeTexto(ARS, c.importe),
        alicuota: producto.alicuota as NocheDeAlojamiento["conceptos"][number]["alicuota"],
        incluido: INCLUIDAS.has(c.clave),
      });
    }
    const deLaHabitacion = habitaciones[indice]?.tipoDeLaHabitacion ?? null;
    noches.push({
      habitacionId: entrada.estadiaId,
      noche: dia,
      tipoVendido: null,
      tipoDeLaHabitacion: deLaHabitacion,
      tipoElegido: elegido,
      conceptos,
      noDormida: cargos.some((c) => c.origen === "NOCHE_NO_DORMIDA"),
      precioDeLista: null,
    });
    elegidas.push({
      noche,
      origenDelTipo:
        elegido !== null ? "ELEGIDO" : deLaHabitacion !== null ? "HABITACION" : "SIN_TIPO",
      cargoIds: cargos.map((c) => c.id),
    });
  }
  return ok({ noches, elegidas });
}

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
  const consumos = entrada.consumos.map((id) =>
    cuenta.pendientes.find((c) => c.id === id && c.origen === "CONSUMO"),
  );
  if (consumos.some((c) => c === undefined || c.ticketId === null)) {
    return err("CARGOS_NO_PENDIENTES");
  }
  const armadas = await armarNoches(tx, contexto, entrada, cuenta);
  if (!armadas.ok) return armadas;

  const renglones: RenglonDeOrigen[] = [];
  let total = importeCero(ARS);
  if (armadas.valor.noches.length > 0) {
    const alojamiento = renglonesDeAlojamiento(armadas.valor.noches, {
      mostrarDescuento: false,
      nombresEnEstaFactura: new Map(enOrden(entrada.nombresEnEstaFactura)),
    });
    if (alojamiento.ok) {
      for (const r of alojamiento.valor.renglones) {
        renglones.push({
          descripcion: r.descripcion,
          cantidad: r.cantidad,
          unidad: null,
          codigo: null,
          precioUnitario: r.precioUnitario,
          alicuota: r.alicuota,
        });
      }
      total = sumar(total, alojamiento.valor.total);
    } else if (alojamiento.error.codigo !== "SIN_NOCHES_A_FACTURAR" || consumos.length === 0) {
      // Solo noches sin cargo junto con consumos: las noches no salen en un renglón y la factura es la de los consumos.
      return alojamiento;
    }
  }

  if (consumos.length > 0) {
    const tickets = await renglonesDeTicketsCargadosEnTx(
      tx,
      contexto,
      {
        estadiaId: entrada.estadiaId,
        ticketIds: consumos.map((c) => c?.ticketId as string),
        largoMaximoDeLaDescripcion: LIMITES_DE_COMPROBANTE.descripcion,
      },
      reglas,
    );
    if (!tickets.ok) return tickets;
    for (const cargo of consumos) {
      const ticket = tickets.valor.find((t) => t.ticketId === cargo?.ticketId);
      const importe = importeDesdeTexto(ARS, cargo?.importe as string);
      if (
        ticket === undefined ||
        importeDesdeTexto(ARS, ticket.total).unidades !== importe.unidades
      ) {
        return err("CONSUMO_NO_COINCIDE");
      }
      for (const r of ticket.renglones) {
        const convertido = aRenglonDeOrigen(r);
        if (!convertido.ok) return convertido;
        renglones.push(convertido.valor);
      }
      total = sumar(total, importe);
    }
  }
  if (renglones.length === 0 || total.unidades <= 0n) return err("SIN_NADA_QUE_FACTURAR");

  const receptor = receptorDeEntrada(entrada.receptor);
  if (!receptor.ok) return err({ codigo: "RECEPTOR_INVALIDO" });
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new RangeError(`no hay fecha de hoy: ${hoy.error}`);
  const desde = fecha(armadas.valor.elegidas[0]?.noche ?? cuenta.entrada);
  const ultima = armadas.valor.elegidas.at(-1)?.noche;
  const siguiente = ultima === undefined ? null : sumarDiasCiviles(fecha(ultima) as FechaCivil, 1);
  const hasta = siguiente === null ? fecha(cuenta.salida) : siguiente.ok ? siguiente.valor : null;
  if (desde === null || hasta === null)
    throw new RangeError("la estadía no tiene un período válido");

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
    },
    reglas,
  );
  if (!emitida.ok) return emitida;

  await registrarFacturacionDeEstadiaEnTx(tx, contexto, {
    id: entrada.facturacionId,
    sucursalId: entrada.sucursalId,
    cuentaId: cuenta.cuentaId,
    estadiaId: entrada.estadiaId,
    comprobanteId: emitida.valor.comprobanteId,
    huella,
    hechaPor: contexto.personaId,
    hechaEn: contexto.ahora,
    cargos: [
      ...armadas.valor.elegidas.flatMap((n) =>
        n.cargoIds.map((cargoId) => ({ cargoId, origenDelTipo: n.origenDelTipo })),
      ),
      ...entrada.consumos.map((cargoId) => ({ cargoId, origenDelTipo: null })),
    ],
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
      comprobanteId: emitida.valor.comprobanteId,
      noches: [...entrada.noches].sort(),
      consumos: entrada.consumos.length,
      total: importeATexto(total),
    },
  });
  return ok({ comprobanteId: emitida.valor.comprobanteId, yaExistia: false });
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
