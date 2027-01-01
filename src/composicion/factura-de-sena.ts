import { exigirSucursal } from "../capacidades/permisos/alcance";
import { exigirAccion } from "../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../contexto/contexto";
import { cantidadDesdeTexto } from "../primitivas/cantidad/cantidad";
import {
  importeATexto,
  importeCero,
  importeDesdeJson,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../primitivas/dinero/precio-unitario";
import { sucursalId } from "../primitivas/identificadores/marca";
import { uuidV5DeLista } from "../primitivas/identificadores/uuid-determinista";
import { huellaDeComando } from "../primitivas/libro/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { esErrorDePersistencia } from "../puertos/transacciones";
import {
  descripcionDeSena,
  emitirFacturaDeOrigenEnTx,
  puntoDeVentaId,
  type RenglonDeOrigen,
} from "../modulos/fiscal/publico";
import {
  clienteDeLaEstadiaEnTx,
  facturaDeSenaEnTx,
  porFacturarDeLaEstadiaEnTx,
  registrarFacturaDeSenaEnTx,
  senasDeLaEstadiaEnTx,
  situacionDeLaSenaEnTx,
} from "../modulos/reservas/publico";
import {
  clientePropuestoEnTx,
  esExentoONoAlcanzado,
  type ClientePropuesto,
} from "./cliente-propuesto";
import type { TxDeApp } from "./conexiones";
import { receptorDeEntrada } from "./entradas-de-facturacion";
import type { DependenciasDeFacturaDeEstadia } from "./factura-de-estadia";
import { enOrden } from "./armado-de-la-factura-de-estadia";
import { fecha } from "./noches-de-la-factura-de-estadia";

/**
 * LA FACTURA DE UNA SEÑA cobrada (0303): por el importe del cobro, como servicio con las fechas de la estadía, con la alícuota que elige quien factura. Todo en una transacción serializable: la
 * factura (PENDIENTE; a ARCA no se envía nada acá), su vínculo con el cobro y la auditoría. Pide lo mismo que facturar la estadía. Un cobro tiene una sola factura que valga (lo impide la base);
 * repetir el mismo pedido devuelve la misma. Facturar la seña es una opción: nada lo exige.
 */
export type EntradaDeFacturaDeSena = Readonly<{
  facturacionId: string;
  estadiaId: string;
  sucursalId: string;
  cobroId: string;
  puntoDeVentaId: string;
  receptor: Readonly<Record<string, unknown>>;
  condicionDeVenta: readonly string[];
  /** `null`: el emisor no discrimina IVA (letra C). En letra A o B fiscal la exige (`FALTA_ALICUOTA`). */
  alicuota: RenglonDeOrigen["alicuota"];
}>;

export type ErrorDeFacturaDeSena =
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "COBRO_NO_ENCONTRADO"
  | "SENA_YA_FACTURADA"
  | Readonly<Record<string, unknown>>
  | (string & {});

export type SalidaDeFacturaDeSena = Readonly<{ comprobanteId: string; yaExistia: boolean }>;
type R = Resultado<SalidaDeFacturaDeSena, ErrorDeFacturaDeSena>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Fijo para siempre: de él sale el id del comprobante de cada factura de seña. */
const ESPACIO = "7c1e9a52-3d84-4b06-9f2a-5e8d0c6b4a31";

const ERROR_DE_LA_SITUACION = {
  NO_ESTA: "COBRO_NO_ENCONTRADO",
  RESERVA_CANCELADA: "SENA_DE_RESERVA_CANCELADA",
  CON_DEVOLUCIONES: "SENA_CON_DEVOLUCIONES",
} as const;

const huellaDe = (e: EntradaDeFacturaDeSena): string =>
  huellaDeComando(
    "FACTURAR_SENA",
    [
      e.estadiaId,
      e.sucursalId,
      e.cobroId,
      e.puntoDeVentaId,
      e.alicuota ?? "",
      JSON.stringify(enOrden(e.receptor as Record<string, string>)),
      JSON.stringify([...e.condicionDeVenta].sort()),
    ],
    [],
  );

async function enTx(
  tx: TxDeApp,
  { reglas }: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo &
    Readonly<{ personaId: NonNullable<ContextoOperativo["personaId"]> }>,
  entrada: EntradaDeFacturaDeSena,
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
  const previa = await facturaDeSenaEnTx(tx, contexto, entrada.facturacionId);
  if (previa !== null) {
    return previa.huella === huella && previa.cobroId === entrada.cobroId
      ? ok({ comprobanteId: previa.comprobanteId, yaExistia: true })
      : err("CLAVE_REUTILIZADA");
  }

  // Primero lo que toma la cuenta (`FOR UPDATE`): dos que facturan la misma estadía se ponen en fila antes de leer señas y cobros.
  const porFacturar = await porFacturarDeLaEstadiaEnTx(tx, contexto, entrada);
  const situacion = await situacionDeLaSenaEnTx(tx, contexto, entrada);
  if (situacion.tipo !== "FACTURABLE") return err(ERROR_DE_LA_SITUACION[situacion.tipo]);
  const { cobro } = situacion;
  const senas = await senasDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId);
  if (senas.some((s) => s.cobroId === cobro.cobroId && s.factura !== null)) {
    return err("SENA_YA_FACTURADA");
  }
  // No se factura de más: la seña entra solo en lo que de la estadía todavía no tiene factura, descontado lo que ya tienen reservado las otras señas facturadas.
  /** Con una nota en trámite sobre lo ya descontado la cuenta da negativa: eso no deja lugar para facturar más. */
  const sinNegativo = (importe: Importe) => (importe.unidades > 0n ? importe : importeCero(ARS));
  const reservado = senas
    .filter((s) => s.factura !== null)
    .reduce(
      (suma, s) =>
        sumar(
          suma,
          s.factura?.autorizada === true
            ? sinNegativo(
                restar(
                  importeDesdeTexto(ARS, s.facturadoEnFirme),
                  importeDesdeTexto(ARS, s.descontado),
                ),
              )
            : importeDesdeTexto(ARS, s.cobrado),
        ),
      importeCero(ARS),
    );
  const disponible = restar(importeDesdeTexto(ARS, porFacturar), reservado);
  if (restar(disponible, importeDesdeJson(cobro.total)).unidades < 0n)
    return err("SENA_SUPERA_LO_POR_FACTURAR");
  const receptor = receptorDeEntrada(entrada.receptor);
  if (!receptor.ok) return err({ codigo: "RECEPTOR_INVALIDO" });
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new RangeError(`no hay fecha de hoy: ${hoy.error}`);
  const desde = fecha(cobro.entrada);
  const hasta = fecha(cobro.salida);
  if (desde === null || hasta === null)
    throw new RangeError("la estadía no tiene un período válido");
  const total = importeDesdeJson(cobro.total);

  const emitida = await emitirFacturaDeOrigenEnTx(
    tx,
    contexto,
    {
      origen: { tipo: "SENA_DE_ESTADIA", id: entrada.facturacionId },
      comprobanteId: uuidV5DeLista(ESPACIO, ["factura-de-sena", entrada.facturacionId]),
      puntoDeVentaId: puntoDeVentaId(entrada.puntoDeVentaId),
      sucursalEsperadaId: sucursalId(entrada.sucursalId),
      receptor: receptor.valor,
      condicionDeVenta: entrada.condicionDeVenta,
      renglones: [
        {
          descripcion: descripcionDeSena(desde, hasta),
          cantidad: cantidadDesdeTexto("1"),
          unidad: null,
          codigo: null,
          precioUnitario: precioUnitarioDesdeTexto(importeATexto(total)),
          alicuota: entrada.alicuota,
        },
      ],
      totalEsperado: total,
      // El exento o no alcanzado se identifica también en la seña: facturada sin nombre, la factura final (que sí lo identifica) no podría descontarla.
      clienteExentoONoAlcanzado: esExentoONoAlcanzado(
        await clientePropuestoEnTx(
          tx,
          contexto.empresaId,
          await clienteDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId),
        ),
      ),
      servicio: { desde, hasta, vencimientoDePago: hoy.valor },
    },
    reglas,
  );
  if (!emitida.ok) return emitida;

  await registrarFacturaDeSenaEnTx(tx, contexto, {
    id: entrada.facturacionId,
    sucursalId: entrada.sucursalId,
    estadiaId: entrada.estadiaId,
    cobroId: entrada.cobroId,
    comprobanteId: emitida.valor.comprobanteId,
    // En letra C el comprobante sale sin alícuota: guardar la elegida haría que la final no descuente la seña (solo descuenta de su misma alícuota) y la facture otra vez.
    alicuota: emitida.valor.tipo === "FACTURA_C" ? null : entrada.alicuota,
    huella,
    hechaPor: contexto.personaId,
    hechaEn: contexto.ahora,
  });
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: contexto.personaId,
    accion: "SENA_FACTURADA",
    entidad: "factura_de_sena",
    entidadId: entrada.facturacionId,
    antes: null,
    despues: {
      estadiaId: entrada.estadiaId,
      cobroId: entrada.cobroId,
      comprobanteId: emitida.valor.comprobanteId,
      total: importeATexto(total),
    },
  });
  return ok({ comprobanteId: emitida.valor.comprobanteId, yaExistia: false });
}

export async function emitirFacturaDeSena(
  dependencias: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: EntradaDeFacturaDeSena,
): Promise<R> {
  const { personaId } = contexto;
  if (personaId === null) throw new RangeError("facturar una seña exige una persona");
  const ids = [
    entrada.facturacionId,
    entrada.estadiaId,
    entrada.sucursalId,
    entrada.cobroId,
    entrada.puntoDeVentaId,
  ];
  if (!ids.every((x) => ES_UUID.test(x))) return err("IDENTIFICADOR_INVALIDO");
  const unIntento = () =>
    dependencias.transacciones.ejecutar({ contexto }, (tx): Promise<R> =>
      enTx(tx, dependencias, { ...contexto, personaId }, entrada),
    );
  let resultado = await unIntento();
  if (
    !resultado.ok &&
    esErrorDePersistencia(resultado.error) &&
    resultado.error.tipo === "Unicidad"
  ) {
    if (resultado.error.restriccion === "factura_de_sena_un_vigente_uk") {
      return err("SENA_YA_FACTURADA");
    }
    resultado = await unIntento();
  }
  return resultado;
}

/**
 * Lo que se ve antes de facturar una seña. No escribe; pide lo mismo que facturarla. El importe lo pone el servidor desde el cobro. Ya facturada o sin cobro vigente no son un error: la pantalla
 * lleva a la factura o a Pendientes en vez de repetir un aviso al actualizar.
 */
export type SenaPorFacturar =
  | Readonly<{
      estado: "POR_FACTURAR";
      total: string;
      descripcion: string;
      clientePropuesto: ClientePropuesto | null;
    }>
  | Readonly<{ estado: "FACTURADA"; comprobanteId: string }>
  | Readonly<{ estado: "NO_ESTA" }>;

export async function verSenaPorFacturar(
  { transacciones, reglas }: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: Readonly<{ estadiaId: string; sucursalId: string; cobroId: string }>,
): Promise<Resultado<SenaPorFacturar, ErrorDeFacturaDeSena>> {
  if (![entrada.estadiaId, entrada.sucursalId, entrada.cobroId].every((x) => ES_UUID.test(x))) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  return transacciones.ejecutar(
    { contexto, soloLectura: true },
    async (tx): Promise<Resultado<SenaPorFacturar, ErrorDeFacturaDeSena>> => {
      const permiso = await exigirAccion(reglas, "comprobantes.emitir", () =>
        tx.autorizacion.delActor(contexto),
      );
      if (!permiso.ok) return permiso;
      const alcance = exigirSucursal(
        await tx.autorizacion.sucursalesDelActor(contexto),
        sucursalId(entrada.sucursalId),
      );
      if (!alcance.ok) return alcance;
      const situacion = await situacionDeLaSenaEnTx(tx, contexto, entrada);
      if (situacion.tipo === "NO_ESTA") return ok({ estado: "NO_ESTA" });
      const senas = await senasDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId);
      const factura = senas.find((s) => s.cobroId === entrada.cobroId)?.factura ?? null;
      if (factura !== null) {
        return ok({ estado: "FACTURADA", comprobanteId: factura.comprobanteId });
      }
      if (situacion.tipo !== "FACTURABLE") return err(ERROR_DE_LA_SITUACION[situacion.tipo]);
      const { cobro } = situacion;
      const desde = fecha(cobro.entrada);
      const hasta = fecha(cobro.salida);
      if (desde === null || hasta === null)
        throw new RangeError("la estadía no tiene un período válido");
      return ok({
        estado: "POR_FACTURAR",
        total: importeATexto(importeDesdeJson(cobro.total)),
        descripcion: descripcionDeSena(desde, hasta),
        clientePropuesto: await clientePropuestoEnTx(
          tx,
          contexto.empresaId,
          await clienteDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId),
        ),
      });
    },
  );
}
