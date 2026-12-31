import { exigirSucursal } from "../capacidades/permisos/alcance";
import { exigirAccion } from "../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../contexto/contexto";
import { cantidadATexto } from "../primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto, sumar, importeCero } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { POLITICA_VIGENTE } from "../primitivas/dinero/redondeo";
import { precioUnitarioATexto } from "../primitivas/dinero/precio-unitario";
import { sucursalId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { calcularRenglones } from "../modulos/fiscal/publico";
import {
  cargosAFacturarEnTx,
  senasDeLaEstadiaEnTx,
  type CargosAFacturar,
} from "../modulos/reservas/publico";
import { hayCobrosDeLaEstadiaEnTx } from "./senas-de-la-factura-a-cuenta";
import {
  clientePropuestoEnTx,
  esExentoONoAlcanzado,
  type ClientePropuesto,
} from "./cliente-propuesto";
import {
  armarLaFacturaEnTx,
  consumosElegidos,
  type FacturaArmadaDeEstadia,
  type SeleccionDeEstadia,
} from "./armado-de-la-factura-de-estadia";
import type { TxDeApp } from "./conexiones";
import { senaSinDondeDescontarseEnTx } from "./sena-sin-donde-descontarse";
import type { DependenciasDeFacturaDeEstadia } from "./factura-de-estadia";
import type { ErrorDeFacturaDeEstadia } from "./factura-de-estadia-tipos";

/**
 * Lo que se ve ANTES de emitir: qué noches y consumos quedan por facturar y qué diría la factura con lo elegido (sin elegir, todo lo pendiente). Arma con la misma función que emite
 * (`armarLaFacturaEnTx`). No escribe. Pide lo mismo que emitir («Emitir comprobantes» y la sucursal). La pantalla no calcula ningún importe: todos salen de acá.
 */
export type EntradaDeVistaPrevia = Pick<
  SeleccionDeEstadia,
  "estadiaId" | "sucursalId" | "senas" | "tiposElegidos" | "nombresEnEstaFactura"
> &
  Partial<Pick<SeleccionDeEstadia, "receptor">> &
  Readonly<{ noches?: readonly string[]; consumos?: readonly string[] }>;

export type VistaPreviaDeEstadia = Readonly<{
  pendientes: Readonly<{
    noches: readonly Readonly<{ noche: string; importe: string; noUtilizada: boolean }>[];
    consumos: readonly Readonly<{ cargoId: string; ticketId: string; importe: string }>[];
  }>;
  seleccion: Readonly<{ noches: readonly string[]; consumos: readonly string[] }>;
  renglones: readonly Readonly<{
    descripcion: string;
    cantidad: string;
    precioUnitario: string;
    alicuota: string | null;
    /** El importe del renglón, calculado como lo calcula el comprobante: la pantalla no multiplica nada. */
    importe: string;
  }>[];
  total: string;
  /** La seña ya facturada que esta factura descuenta, por cobro. Los renglones y el total ya vienen netos. */
  descontado: readonly Readonly<{ cobroId: string; importe: string }>[];
  avisos: FacturaArmadaDeEstadia["alojamiento"];
  clientePropuesto: ClientePropuesto | null;
  /** La estadía tiene cobros que siguen valiendo: a cuenta va el total y lo cobrado se descuenta solo (no se pregunta importe). */
  hayCobros: boolean;
  /** Lo facturado de señas a otros datos de cliente, que no se descuenta: se avisa (texto decimal) o `null`. */
  senaConOtrosDatos: string | null;
  /** Lo facturado de señas con otra alícuota, que no se descuenta: se avisa sin frenar (texto decimal) o `null`. */
  senaConOtraAlicuota: string | null;
  /** Esa seña salió sin identificar y el receptor de esta factura es exento o no alcanzado: no hay datos con los que descontarla, se rehace con una nota de crédito. */
  senaARehacer: boolean;
}>;

function pendientesDe(cuenta: CargosAFacturar): VistaPreviaDeEstadia["pendientes"] {
  const noches = new Map<string, { total: string[]; noUtilizada: boolean }>();
  const consumos: { cargoId: string; ticketId: string; importe: string }[] = [];
  for (const c of cuenta.pendientes) {
    if (c.origen === "CONSUMO") {
      if (c.ticketId !== null && importeDesdeTexto(ARS, c.importe).unidades !== 0n)
        consumos.push({ cargoId: c.id, ticketId: c.ticketId, importe: c.importe });
      continue;
    }
    if (c.noche === null) continue;
    const previa = noches.get(c.noche) ?? { total: [], noUtilizada: false };
    previa.total.push(c.importe);
    previa.noUtilizada ||= c.origen === "NOCHE_NO_DORMIDA";
    noches.set(c.noche, previa);
  }
  return {
    // Una noche o un consumo en cero (una cortesía) no se factura: no se ofrece, y con solo eso no queda nada por facturar.
    noches: [...noches]
      .filter(([, n]) => n.total.some((i) => importeDesdeTexto(ARS, i).unidades !== 0n))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([noche, n]) => ({
        noche,
        importe: importeATexto(
          n.total.reduce((s, i) => sumar(s, importeDesdeTexto(ARS, i)), importeCero(ARS)),
        ),
        noUtilizada: n.noUtilizada,
      })),
    consumos,
  };
}

async function enTx(
  tx: TxDeApp,
  { reglas }: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: EntradaDeVistaPrevia,
): Promise<Resultado<VistaPreviaDeEstadia, ErrorDeFacturaDeEstadia>> {
  const permiso = await exigirAccion(reglas, "comprobantes.emitir", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    sucursalId(entrada.sucursalId),
  );
  if (!alcance.ok) return alcance;
  const cuenta = await cargosAFacturarEnTx(tx, contexto, entrada);
  if (cuenta === null) return err("ESTADIA_SIN_CUENTA");
  const pendientes = pendientesDe(cuenta);
  const seleccion = {
    noches: entrada.noches ?? pendientes.noches.map((n) => n.noche),
    consumos: entrada.consumos ?? pendientes.consumos.map((c) => c.cargoId),
  };
  const clientePropuesto = await clientePropuestoEnTx(
    tx,
    contexto.empresaId,
    cuenta.clienteParteId,
  );
  const hayCobros = await hayCobrosDeLaEstadiaEnTx(tx, contexto, {
    estadiaId: entrada.estadiaId,
    sucursalId: entrada.sucursalId,
  });
  const nada = {
    clientePropuesto,
    hayCobros,
    pendientes,
    seleccion,
    renglones: [],
    total: "0.00",
    descontado: [],
    avisos: null,
    senaConOtrosDatos: null,
    senaConOtraAlicuota: null,
    senaARehacer: false,
  };
  if (seleccion.noches.length + seleccion.consumos.length === 0) return ok(nada);
  const consumos = consumosElegidos(cuenta, seleccion.consumos);
  if (consumos === null) return err("CARGOS_NO_PENDIENTES");
  const armada = await armarLaFacturaEnTx(
    tx,
    reglas,
    contexto,
    { ...entrada, ...seleccion },
    cuenta,
    consumos,
  );
  if (!armada.ok) return armada;
  // Con la seña cubriendo todo no hay factura ni nada que calcular: los renglones van en cero.
  const calculo = calcularRenglones(
    ARS,
    armada.valor.renglones.map((r) => ({ ...r, descuento: null })),
    "IVA_INCLUIDO",
    POLITICA_VIGENTE,
  );
  if (!calculo.ok && armada.valor.total.unidades > 0n) return err("SIN_NADA_QUE_FACTURAR");
  const senaARehacer =
    armada.valor.senaConOtrosDatos.unidades > 0n &&
    // Lo decide el RECEPTOR de esta factura: si va a una empresa que no es exenta, no hay nada que rehacer para ella.
    esExentoONoAlcanzado({ condicionIva: entrada.receptor?.["condicionIva"] }) &&
    (await senasDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId)).some(
      (s) => s.factura?.documento.tipo === "SIN_IDENTIFICAR",
    );
  const conOtraAlicuota = await senaSinDondeDescontarseEnTx(tx, reglas, contexto, {
    entrada: { ...entrada, ...seleccion },
    cuenta,
    armada: armada.valor,
  });
  return ok({
    senaARehacer,
    clientePropuesto,
    hayCobros,
    pendientes,
    seleccion,
    renglones: armada.valor.renglones.map((r, i) => ({
      descripcion: r.descripcion,
      cantidad: cantidadATexto(r.cantidad),
      precioUnitario: precioUnitarioATexto(r.precioUnitario),
      alicuota: r.alicuota,
      importe: importeATexto((calculo.ok ? calculo.valor.renglones[i] : null) ?? importeCero(ARS)),
    })),
    total: importeATexto(armada.valor.total),
    descontado: [...new Set(armada.valor.descuentos.map((d) => d.cobroId))].map((cobroId) => ({
      cobroId,
      importe: importeATexto(
        armada.valor.descuentos
          .filter((d) => d.cobroId === cobroId)
          .reduce((suma, d) => sumar(suma, d.importe), importeCero(ARS)),
      ),
    })),
    avisos: armada.valor.alojamiento,
    senaConOtraAlicuota: conOtraAlicuota.unidades > 0n ? importeATexto(conOtraAlicuota) : null,
    senaConOtrosDatos:
      armada.valor.senaConOtrosDatos.unidades > 0n
        ? importeATexto(armada.valor.senaConOtrosDatos)
        : null,
  });
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function previsualizarFacturaDeEstadia(
  dependencias: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: EntradaDeVistaPrevia,
) {
  if (!ES_UUID.test(entrada.estadiaId) || !ES_UUID.test(entrada.sucursalId)) {
    return err("IDENTIFICADOR_INVALIDO" as const);
  }
  return dependencias.transacciones.ejecutar({ contexto }, (tx) =>
    enTx(tx, dependencias, contexto, entrada),
  );
}
