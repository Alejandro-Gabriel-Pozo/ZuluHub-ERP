import { sucursalesEnAlcance } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { alcanzaAlGasto } from "../dominio/alcance-del-gasto";
import { esUuid } from "../dominio/identificadores";
import {
  DIAS_DE_LA_VENTANA_DE_SALIDAS,
  MAXIMO_DE_SALIDAS_OFRECIDAS,
  salidaCumpleParaElGasto,
} from "../dominio/marca-de-salida";
import { gastoParaMarcar } from "../casos-de-uso/marcar-salida-con-gasto";
import type {
  DependenciasDeConsultasDeCompras,
  TxDeConsultasDeCompras,
} from "../casos-de-uso/contrato";
import type { Lector, RDeConsulta } from "./comun";

/**
 * Las salidas de Caja de un gasto (Compras GS-MARCA; «Esa salida ya tiene factura»): las CANDIDATAS a marcarse contra él y las marcas VIGENTES que ya tiene. Es una lectura (guard `gastos.ver`); el alcance es el del
 * gasto (su imputación, como la ficha) y de las salidas solo salen las de sucursales dentro del alcance de quien mira. NO lleva importes (la salida tiene el mismo importe que el total del gasto, que solo ve quien tiene
 * `costos.ver`) ni el nombre de ningún tercero. Un gasto anulado no ofrece candidatas (sí sus marcas, para poder anularlas).
 */
export type SalidaParaElegir = Readonly<{
  salidaId: string;
  /** `AAAA-MM-DD`: la fecha de negocio de la salida. */
  fechaNegocio: string;
  motivo: string;
}>;

export type MarcaVigenteDeUnGasto = Readonly<{
  marcaId: string;
  salidaId: string;
  /** La fecha y el motivo de la SALIDA marcada (`null` si no se puede leer: otra sucursal fuera del alcance de quien mira). */
  salida: Readonly<{ fechaNegocio: string; motivo: string }> | null;
  /** El motivo con que se marcó. */
  motivoDeLaMarca: string;
  registradoPor: string;
  registradoEn: string;
}>;

export type SalidasDeUnGasto = Readonly<{
  candidatas: readonly SalidaParaElegir[];
  marcadas: readonly MarcaVigenteDeUnGasto[];
}>;

export function armarConsultasDeSalidasDeUnGasto(
  leer: Lector,
  salidasDeCaja: DependenciasDeConsultasDeCompras["salidasDeCaja"],
) {
  return {
    /** Ver `SalidasDeUnGasto`. `null` si el gasto no existe, es de otra empresa o no es un gasto. Pide `gastos.ver`. */
    salidasCandidatasParaUnGasto(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteId: string }>,
    ): Promise<RDeConsulta<SalidasDeUnGasto | null>> {
      if (!esUuid(entrada.comprobanteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, ["gastos.ver"], (tx) =>
        salidasDeUnGastoDentro(tx, contexto, salidasDeCaja, entrada.comprobanteId),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}

async function salidasDeUnGastoDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  salidasDeCaja: DependenciasDeConsultasDeCompras["salidasDeCaja"],
  comprobanteId: string,
): Promise<Resultado<SalidasDeUnGasto | null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const { empresaId } = contexto;
  if ((await tx.gastos.periodoDe(empresaId, comprobanteId)) === null) return ok(null);
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  const vigente = await tx.gastos.imputacionVigenteDe(empresaId, comprobanteId);
  if (!alcanzaAlGasto(alcance, vigente.filas)) return err("SUCURSAL_FUERA_DE_ALCANCE");
  const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, comprobanteId);
  if (comprobante === null) return ok(null);
  const enAlcance = (sucursal: string): boolean =>
    sucursalesEnAlcance(alcance, [{ id: sucursalId(sucursal) }]).length > 0;

  const marcas = await tx.marcasDeSalida.vigentesDelGasto(empresaId, comprobante.id);
  const marcadas: MarcaVigenteDeUnGasto[] = [];
  for (const marca of marcas) {
    const salida = await salidasDeCaja?.obtener(tx, contexto, { salidaId: marca.salidaId });
    marcadas.push({
      marcaId: marca.id,
      salidaId: marca.salidaId,
      salida:
        salida === null || salida === undefined || !enAlcance(salida.sucursalId)
          ? null
          : { fechaNegocio: salida.fechaNegocio, motivo: salida.motivo },
      motivoDeLaMarca: marca.motivo,
      registradoPor: marca.registradoPor,
      registradoEn: marca.registradoEn.toISOString(),
    });
  }
  if (comprobante.estado === "ANULADO" || salidasDeCaja === undefined) {
    return ok({ candidatas: [], marcadas });
  }
  const gasto = await gastoParaMarcar(tx, empresaId, comprobante);
  const leidas = await salidasDeCaja.candidatas(tx, contexto, {
    importe: gasto.totalSegunFactura,
    sucursalIds: gasto.sucursalIds,
    fecha: gasto.fecha,
    dias: DIAS_DE_LA_VENTANA_DE_SALIDAS,
    limite: MAXIMO_DE_SALIDAS_OFRECIDAS,
  });
  const yaMarcadas = new Set(
    await tx.marcasDeSalida.salidasMarcadas(
      empresaId,
      leidas.map((s) => s.id),
    ),
  );
  return ok({
    marcadas,
    candidatas: leidas
      .filter(
        (s) =>
          !yaMarcadas.has(s.id) && enAlcance(s.sucursalId) && salidaCumpleParaElGasto(s, gasto),
      )
      .map((s) => ({ salidaId: s.id, fechaNegocio: s.fechaNegocio, motivo: s.motivo })),
  });
}
