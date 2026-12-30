import { numeroDeDocumentoDesdeTexto } from "../primitivas/identificacion-fiscal/documento";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { sumarDiasCiviles, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import {
  descontarAnticipos,
  LIMITES_DE_COMPROBANTE,
  renglonesDeAlojamiento,
  type AnticipoDisponible,
  type RenglonDeOrigen,
  type RenglonesDeAlojamiento,
} from "../modulos/fiscal/publico";
import {
  senasDeLaEstadiaEnTx,
  type CargosAFacturar,
  type SenaDeLaEstadia,
} from "../modulos/reservas/publico";
import { renglonesDeTicketsCargadosEnTx } from "../modulos/ventas/publico";
import type { TxDeApp } from "./conexiones";
import type {
  EntradaDeFacturaDeEstadia,
  ErrorDeFacturaDeEstadia,
} from "./factura-de-estadia-tipos";
import { aRenglonDeOrigen } from "./facturacion-de-tickets";
import {
  armarNochesDeLaEstadia,
  fecha,
  type NocheElegida,
} from "./noches-de-la-factura-de-estadia";

/**
 * QUÉ DICE la factura de una estadía para una selección: renglones, total, período y avisos. Un solo lugar: lo usan la emisión y la vista previa, así lo que se ve antes de emitir es lo que sale.
 */
export type SeleccionDeEstadia = Pick<
  EntradaDeFacturaDeEstadia,
  | "estadiaId"
  | "sucursalId"
  | "noches"
  | "consumos"
  | "senas"
  | "tiposElegidos"
  | "nombresEnEstaFactura"
> &
  /** A quién va la factura: decide qué señas se descuentan. Sin decirlo, se toma como sin identificar. */
  Partial<Pick<EntradaDeFacturaDeEstadia, "receptor">>;

export type FacturaArmadaDeEstadia = Readonly<{
  renglones: readonly RenglonDeOrigen[];
  /** Lo que queda por facturar: los cargos menos la seña descontada. Cero: la seña cubre todo y no hay factura. */
  total: Importe;
  /** Cuánto se descontó de cada seña, por renglón (1 es el primero). */
  descuentos: readonly Readonly<{ cobroId: string; posicion: number; importe: Importe }>[];
  elegidas: readonly NocheElegida[];
  desde: FechaCivil;
  hasta: FechaCivil;
  /** `null` si la factura no lleva renglones de noches. */
  alojamiento: Pick<
    RenglonesDeAlojamiento,
    "tipoTomadoDeLaHabitacion" | "sinTipo" | "nombresAcortados"
  > | null;
  /** Señas facturadas a otro documento, que esta factura no descuenta. */
  /** Lo facturado de señas al mismo receptor que no se descuenta porque su alícuota no está (o ya no alcanza) entre lo que se factura. */
  senaConOtraAlicuota: Importe;
  senaConOtrosDatos: Importe;
}>;

type CargoPendiente = CargosAFacturar["pendientes"][number];

export const enOrden = (registro: Readonly<Record<string, string>> | undefined) =>
  Object.entries(registro ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));

/** Los cargos de consumo elegidos; `null` si alguno no está pendiente. */
export function consumosElegidos(
  cuenta: CargosAFacturar,
  ids: readonly string[],
): readonly CargoPendiente[] | null {
  const elegidos: CargoPendiente[] = [];
  for (const id of ids) {
    const cargo = cuenta.pendientes.find((c) => c.id === id && c.origen === "CONSUMO");
    if (cargo === undefined || cargo.ticketId === null) return null;
    elegidos.push(cargo);
  }
  return elegidos;
}

/** La identidad de un receptor para comparar: tipo y número de documento en su forma canónica. Dos sin identificar son el mismo: SUPUESTO (DEC-FIS-109). */
function claveDeDocumento(tipo: unknown, numero: unknown): string {
  // Lo que no sea texto no identifica a nadie: cuenta como sin identificar y la emisión lo rechaza por el dato.
  if (typeof tipo !== "string" || tipo === "SIN_IDENTIFICAR") return "SIN_IDENTIFICAR";
  const escrito = typeof numero === "string" ? numero.trim() : "";
  const canonico = numeroDeDocumentoDesdeTexto(
    tipo as Parameters<typeof numeroDeDocumentoDesdeTexto>[0],
    escrito,
  );
  return `${tipo}:${canonico.ok ? canonico.valor : escrito}`;
}

const documentoDe = (receptor: SeleccionDeEstadia["receptor"]): string => {
  const documento = receptor?.["documento"] as { tipo?: unknown; numero?: unknown } | undefined;
  return claveDeDocumento(documento?.tipo, documento?.numero);
};

/**
 * De qué señas se descuenta y cuánto queda disponible de cada una. Solo cuenta lo facturado y autorizado. Sin elegir, todas; una factura de seña todavía sin autorizar frena (salvo que quien factura
 * la deje afuera). Elegir un cobro que no es de la estadía es una selección inválida.
 */
function senasADescontar(
  senas: readonly SenaDeLaEstadia[],
  elegidas: readonly string[] | undefined,
  receptor: string,
): Resultado<readonly AnticipoDisponible[], ErrorDeFacturaDeEstadia> {
  if (elegidas !== undefined && !elegidas.every((id) => senas.some((s) => s.cobroId === id))) {
    return err("SELECCION_INVALIDA");
  }
  // Dueño, 29/12/2026: la seña se descuenta solo en una factura al mismo receptor que la de la seña.
  const consideradas = senas.filter(
    (s) =>
      (elegidas?.includes(s.cobroId) ?? true) &&
      s.factura !== null &&
      claveDeDocumento(s.factura.documento.tipo, s.factura.documento.numero) === receptor,
  );
  if (consideradas.some((s) => s.factura?.autorizada === false)) {
    return err("SENA_EN_TRAMITE");
  }
  return ok(
    consideradas.flatMap((s) => {
      const disponible = restar(
        importeDesdeTexto(ARS, s.facturadoEnFirme),
        importeDesdeTexto(ARS, s.descontado),
      );
      return disponible.unidades > 0n
        ? [
            {
              id: s.cobroId,
              alicuota: (s.factura?.alicuota ?? null) as AnticipoDisponible["alicuota"],
              disponible,
            },
          ]
        : [];
    }),
  );
}

/**
 * Lo facturado de señas a OTRO documento y todavía sin descontar: esta factura no lo baja y se avisa sin bloquear (dueño, 29/12/2026). Una seña todavía sin autorizar cuenta por lo cobrado.
 */
function senaFacturadaAOtro(
  senas: readonly SenaDeLaEstadia[],
  elegidas: readonly string[] | undefined,
  receptor: string,
): Importe {
  return senas.reduce((suma, s) => {
    if (s.factura === null || !(elegidas?.includes(s.cobroId) ?? true)) return suma;
    if (claveDeDocumento(s.factura.documento.tipo, s.factura.documento.numero) === receptor)
      return suma;
    const facturado = s.factura.autorizada ? s.facturadoEnFirme : s.cobrado;
    const sinDescontar = restar(
      importeDesdeTexto(ARS, facturado),
      importeDesdeTexto(ARS, s.descontado),
    );
    return sinDescontar.unidades > 0n ? sumar(suma, sinDescontar) : suma;
  }, importeCero(ARS));
}

export async function armarLaFacturaEnTx(
  tx: TxDeApp,
  reglas: ReglasDeEmpresa,
  contexto: ContextoOperativo,
  entrada: SeleccionDeEstadia,
  cuenta: CargosAFacturar,
  consumos: readonly CargoPendiente[],
): Promise<Resultado<FacturaArmadaDeEstadia, ErrorDeFacturaDeEstadia>> {
  const armadas = await armarNochesDeLaEstadia(tx, contexto, entrada, cuenta);
  if (!armadas.ok) return armadas;
  const { elegidas } = armadas.valor;
  const renglones: RenglonDeOrigen[] = [];
  let avisos: FacturaArmadaDeEstadia["alojamiento"] = null;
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
      const { tipoTomadoDeLaHabitacion, sinTipo, nombresAcortados } = alojamiento.valor;
      avisos = { tipoTomadoDeLaHabitacion, sinTipo, nombresAcortados };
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
      const ticket = tickets.valor.find((t) => t.ticketId === cargo.ticketId);
      const importe = importeDesdeTexto(ARS, cargo.importe);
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
  const desde = fecha(elegidas[0]?.noche ?? cuenta.entrada);
  const ultima = elegidas.at(-1)?.noche;
  const siguiente = ultima === undefined ? null : sumarDiasCiviles(fecha(ultima) as FechaCivil, 1);
  const hasta = siguiente === null ? fecha(cuenta.salida) : siguiente.ok ? siguiente.valor : null;
  if (desde === null || hasta === null)
    throw new RangeError("la estadía no tiene un período válido");

  const deLaEstadia = await senasDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId);
  const senas = senasADescontar(deLaEstadia, entrada.senas, documentoDe(entrada.receptor));
  if (!senas.ok) return senas;
  const neto = descontarAnticipos(renglones, senas.valor);
  if (!neto.ok) return err("DATO_DE_FACTURA_INVALIDO");
  // Sin descuentos queda el total de los cargos tal cual; con descuentos, lo que queda es cargos menos seña.
  const descuentos = neto.valor.descuentos.map((d) => ({
    cobroId: d.id,
    posicion: d.posicion,
    importe: d.importe,
  }));
  const aFacturar = descuentos.reduce((queda, d) => restar(queda, d.importe), total);
  // Queda algo por facturar y aun así una seña no se usó entera: sus renglones de la misma alícuota se acabaron (o no hay), y lo demás se factura sin descontarla.
  const senaConOtraAlicuota =
    aFacturar.unidades > 0n
      ? senas.valor
          .filter((s) => s.alicuota !== null)
          .reduce(
            (suma, s) =>
              sumar(
                suma,
                descuentos
                  .filter((d) => d.cobroId === s.id)
                  .reduce((queda, d) => restar(queda, d.importe), s.disponible),
              ),
            importeCero(ARS),
          )
      : importeCero(ARS);

  return ok({
    renglones: neto.valor.renglones,
    total: aFacturar,
    descuentos,
    elegidas,
    desde,
    hasta,
    alojamiento: avisos,
    senaConOtraAlicuota,
    senaConOtrosDatos: senaFacturadaAOtro(
      deLaEstadia,
      entrada.senas,
      documentoDe(entrada.receptor),
    ),
  });
}
