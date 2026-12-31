import { exigirSucursal } from "../capacidades/permisos/alcance";
import { exigirAccion } from "../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../contexto/contexto";
import { cantidadDesdeTexto } from "../primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../primitivas/dinero/precio-unitario";
import { sucursalId } from "../primitivas/identificadores/marca";
import { uuidV5DeLista } from "../primitivas/identificadores/uuid-determinista";
import { huellaDeComando } from "../primitivas/libro/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import { esErrorDePersistencia } from "../puertos/transacciones";
import {
  descripcionDePenalidad,
  emitirFacturaDeOrigenEnTx,
  puntoDeVentaId,
  type RenglonDeOrigen,
} from "../modulos/fiscal/publico";
import {
  clienteDeLaEstadiaEnTx,
  facturaDeRetencionEnTx,
  registrarFacturaDeRetencionEnTx,
  retencionesDeLaEstadiaEnTx,
} from "../modulos/reservas/publico";
import { enOrden } from "./armado-de-la-factura-de-estadia";
import {
  clientePropuestoEnTx,
  esExentoONoAlcanzado,
  type ClientePropuesto,
} from "./cliente-propuesto";
import type { TxDeApp } from "./conexiones";
import { receptorDeEntrada } from "./entradas-de-facturacion";
import type { DependenciasDeFacturaDeEstadia } from "./factura-de-estadia";
import { fecha } from "./noches-de-la-factura-de-estadia";

/**
 * LA FACTURA DE LO RETENIDO de una seña (0323; A-112 punto 12): la penalidad, por lo retenido, con las fechas de la estadía y la alícuota que elige quien factura (mismas reglas que la factura de la seña).
 * Todo en una transacción serializable: la factura (PENDIENTE; a ARCA no se envía nada acá), su vínculo con la retención y la auditoría. Una retención tiene una sola factura que valga (lo impide la base);
 * repetir el mismo pedido devuelve la misma. Con la seña entera ya facturada no se emite nada más.
 */
export type EntradaDeFacturaDeRetencion = Readonly<{
  facturacionId: string;
  estadiaId: string;
  sucursalId: string;
  resolucionId: string;
  puntoDeVentaId: string;
  receptor: Readonly<Record<string, unknown>>;
  condicionDeVenta: readonly string[];
  alicuota: RenglonDeOrigen["alicuota"];
}>;

export type ErrorDeFacturaDeRetencion =
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "RETENCION_NO_ENCONTRADA"
  | "RETENCION_YA_FACTURADA"
  | Readonly<Record<string, unknown>>
  | (string & {});

type R = Resultado<
  Readonly<{ comprobanteId: string; yaExistia: boolean }>,
  ErrorDeFacturaDeRetencion
>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Fijo para siempre: de él sale el id del comprobante de cada factura de retención. */
const ESPACIO = "3f6b2c91-8a4d-4e57-b1c0-9d2f7a5e8c13";

const huellaDe = (e: EntradaDeFacturaDeRetencion): string =>
  huellaDeComando(
    "FACTURAR_RETENCION",
    [
      e.estadiaId,
      e.sucursalId,
      e.resolucionId,
      e.puntoDeVentaId,
      e.alicuota ?? "",
      JSON.stringify(enOrden(e.receptor as Record<string, string>)),
      JSON.stringify([...e.condicionDeVenta].sort()),
    ],
    [],
  );

/** La retención vigente de esa estadía (de esa sucursal) y las fechas de la estadía; `null` si no está. */
async function retencionEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  dato: Readonly<{ estadiaId: string; sucursalId: string; resolucionId: string }>,
) {
  const estadia = await tx.estadias.porId(contexto.empresaId, dato.estadiaId);
  if (estadia === null || estadia.sucursalId !== dato.sucursalId) return null;
  const retencion = (await retencionesDeLaEstadiaEnTx(tx, contexto, dato.estadiaId)).find(
    (r) => r.resolucionId === dato.resolucionId,
  );
  if (retencion === undefined) return null;
  const desde = fecha(estadia.entrada);
  const hasta = fecha(estadia.salida);
  if (desde === null || hasta === null)
    throw new RangeError("la estadía no tiene un período válido");
  return { retencion, desde, hasta, total: importeDesdeTexto(ARS, retencion.importe) };
}

async function enTx(
  tx: TxDeApp,
  { reglas }: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo &
    Readonly<{ personaId: NonNullable<ContextoOperativo["personaId"]> }>,
  entrada: EntradaDeFacturaDeRetencion,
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
  const previa = await facturaDeRetencionEnTx(tx, contexto, entrada.facturacionId);
  if (previa !== null) {
    return previa.huella === huella && previa.resolucionId === entrada.resolucionId
      ? ok({ comprobanteId: previa.comprobanteId, yaExistia: true })
      : err("CLAVE_REUTILIZADA");
  }

  const hallada = await retencionEnTx(tx, contexto, entrada);
  if (hallada === null) return err("RETENCION_NO_ENCONTRADA");
  const { retencion, desde, hasta, total } = hallada;
  if (retencion.comprobanteId !== null) return err("RETENCION_YA_FACTURADA");
  // La seña entera ya tiene su factura: de lo retenido no se emite nada más.
  if (retencion.senaFacturada) return err("SENA_YA_FACTURADA");
  const receptor = receptorDeEntrada(entrada.receptor);
  if (!receptor.ok) return err({ codigo: "RECEPTOR_INVALIDO" });
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new RangeError(`no hay fecha de hoy: ${hoy.error}`);

  const emitida = await emitirFacturaDeOrigenEnTx(
    tx,
    contexto,
    {
      origen: { tipo: "RETENCION_DE_SENA", id: entrada.facturacionId },
      comprobanteId: uuidV5DeLista(ESPACIO, ["factura-de-retencion", entrada.facturacionId]),
      puntoDeVentaId: puntoDeVentaId(entrada.puntoDeVentaId),
      sucursalEsperadaId: sucursalId(entrada.sucursalId),
      receptor: receptor.valor,
      condicionDeVenta: entrada.condicionDeVenta,
      renglones: [
        {
          descripcion: descripcionDePenalidad(desde, hasta),
          cantidad: cantidadDesdeTexto("1"),
          unidad: null,
          codigo: null,
          precioUnitario: precioUnitarioDesdeTexto(importeATexto(total)),
          alicuota: entrada.alicuota,
        },
      ],
      totalEsperado: total,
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

  await registrarFacturaDeRetencionEnTx(tx, contexto, {
    id: entrada.facturacionId,
    sucursalId: entrada.sucursalId,
    estadiaId: entrada.estadiaId,
    cobroId: retencion.cobroId,
    resolucionId: entrada.resolucionId,
    comprobanteId: emitida.valor.comprobanteId,
    alicuota: emitida.valor.tipo === "FACTURA_C" ? null : entrada.alicuota,
    huella,
    hechaPor: contexto.personaId,
    hechaEn: contexto.ahora,
  });
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: contexto.personaId,
    accion: "RETENCION_FACTURADA",
    entidad: "factura_de_retencion",
    entidadId: entrada.facturacionId,
    antes: null,
    despues: {
      estadiaId: entrada.estadiaId,
      resolucionId: entrada.resolucionId,
      comprobanteId: emitida.valor.comprobanteId,
      total: importeATexto(total),
    },
  });
  return ok({ comprobanteId: emitida.valor.comprobanteId, yaExistia: false });
}

export async function emitirFacturaDeRetencion(
  dependencias: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: EntradaDeFacturaDeRetencion,
): Promise<R> {
  const { personaId } = contexto;
  if (personaId === null) throw new RangeError("facturar una retención exige una persona");
  const ids = [
    entrada.facturacionId,
    entrada.estadiaId,
    entrada.sucursalId,
    entrada.resolucionId,
    entrada.puntoDeVentaId,
  ];
  if (!ids.every((x) => ES_UUID.test(x))) return err("IDENTIFICADOR_INVALIDO");
  const unIntento = () =>
    dependencias.transacciones.ejecutar({ contexto }, (tx): Promise<R> =>
      enTx(tx, dependencias, { ...contexto, personaId }, entrada),
    );
  let resultado = await unIntento();
  // Perdió una carrera (no quedó nada escrito): otra persona la facturó, o el mismo pedido llegó dos veces y se relee.
  if (
    !resultado.ok &&
    esErrorDePersistencia(resultado.error) &&
    resultado.error.tipo === "Unicidad"
  ) {
    if (resultado.error.restriccion === "factura_de_retencion_un_vigente_uk") {
      return err("RETENCION_YA_FACTURADA");
    }
    resultado = await unIntento();
  }
  return resultado;
}

/** Lo que se ve antes de facturarla. No escribe; pide lo mismo que facturarla. El importe lo pone el servidor. */
export type RetencionPorFacturar =
  | Readonly<{
      estado: "POR_FACTURAR";
      total: string;
      descripcion: string;
      clientePropuesto: ClientePropuesto | null;
    }>
  | Readonly<{ estado: "FACTURADA"; comprobanteId: string }>
  | Readonly<{ estado: "NO_ESTA" }>;

export async function verRetencionPorFacturar(
  { transacciones, reglas }: DependenciasDeFacturaDeEstadia,
  contexto: ContextoOperativo,
  entrada: Readonly<{ estadiaId: string; sucursalId: string; resolucionId: string }>,
): Promise<Resultado<RetencionPorFacturar, ErrorDeFacturaDeRetencion>> {
  if (
    ![entrada.estadiaId, entrada.sucursalId, entrada.resolucionId].every((x) => ES_UUID.test(x))
  ) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  return transacciones.ejecutar(
    { contexto, soloLectura: true },
    async (tx): Promise<Resultado<RetencionPorFacturar, ErrorDeFacturaDeRetencion>> => {
      const permiso = await exigirAccion(reglas, "comprobantes.emitir", () =>
        tx.autorizacion.delActor(contexto),
      );
      if (!permiso.ok) return permiso;
      const alcance = exigirSucursal(
        await tx.autorizacion.sucursalesDelActor(contexto),
        sucursalId(entrada.sucursalId),
      );
      if (!alcance.ok) return alcance;
      const hallada = await retencionEnTx(tx, contexto, entrada);
      if (hallada === null) return ok({ estado: "NO_ESTA" });
      const { retencion, desde, hasta, total } = hallada;
      if (retencion.comprobanteId !== null) {
        return ok({ estado: "FACTURADA", comprobanteId: retencion.comprobanteId });
      }
      if (retencion.senaFacturada) return ok({ estado: "NO_ESTA" });
      return ok({
        estado: "POR_FACTURAR",
        total: importeATexto(total),
        descripcion: descripcionDePenalidad(desde, hasta),
        clientePropuesto: await clientePropuestoEnTx(
          tx,
          contexto.empresaId,
          await clienteDeLaEstadiaEnTx(tx, contexto, entrada.estadiaId),
        ),
      });
    },
  );
}
