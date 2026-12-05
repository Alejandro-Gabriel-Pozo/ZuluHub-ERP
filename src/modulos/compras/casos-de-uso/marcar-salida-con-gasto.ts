import type { ContextoOperativo } from "../../../contexto/contexto";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { decidirPorHuella } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import {
  huellaDeLaMarca,
  salidaCumpleParaElGasto,
  type GastoParaMarcar,
} from "../dominio/marca-de-salida";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeMarcarSalidaConGasto = Readonly<{
  /** La genera la pantalla al abrirse: repetir el pedido (doble clic, reintento de red) no duplica la marca. */
  clave: string;
  salidaId: string;
  comprobanteId: string;
  motivo: string;
}>;

export type SalidaDeMarcarSalidaConGasto = Readonly<{
  marcaId: string;
  /** La misma clave y el mismo contenido: no se escribió ni se auditó de nuevo. */
  yaExistia: boolean;
}>;

/** Lo que cuenta de un gasto para decidir si una salida le corresponde: su total según la factura, su fecha y las sucursales de su imputación vigente (sin «sin sucursal»). */
export async function gastoParaMarcar(
  tx: Pick<TxDeCompras, "gastos">,
  empresaId: ContextoOperativo["empresaId"],
  comprobante: Readonly<{
    id: string;
    totalSegunFactura: string;
    fechaDelComprobante: string | null;
    fechaNegocio: string;
  }>,
): Promise<GastoParaMarcar> {
  const vigente = await tx.gastos.imputacionVigenteDe(empresaId, comprobante.id);
  return {
    totalSegunFactura: comprobante.totalSegunFactura,
    fecha: comprobante.fechaDelComprobante ?? comprobante.fechaNegocio,
    sucursalIds: vigente.filas.flatMap((f) => (f.sucursalId === null ? [] : [f.sucursalId])),
  };
}

/**
 * MARCAR una salida de Caja con un gasto: «Esa salida ya tiene factura» (Compras, tramo GS-MARCA; diseño §5.3; decisión del dueño del 03/12/2026 y su agregado: la marca deja quién y cuándo y se anula con un espejo,
 * porque saca dinero del informe). Guard `gastos.registrar`; alcance sobre el gasto (la regla de GS-3: su imputación) Y sobre la sucursal de la salida. El gasto no está anulado. La salida tiene que ser candidata
 * (`salidaCumpleParaElGasto`: con rubro, no anulada, mismo importe, sucursal del gasto, ±15 días: lo decide el servidor, no la pantalla) y NO tener una marca vigente: si la tiene, `SALIDA_YA_MARCADA` con el id de la ganadora.
 * No hay vínculo automático ni la salida paga el gasto: solo sale del total del informe.
 *
 * Idempotencia: la clave de la pantalla + la huella (salida, gasto, motivo): la misma clave y el mismo contenido devuelven `yaExistia` sin escribir ni auditar de nuevo; otro contenido con la misma clave, `CLAVE_REUTILIZADA`.
 * Marcar de nuevo después de anular la marca entra como una marca nueva. Concurrencia: el gasto se BLOQUEA (marcar, anular el gasto, ajustarlo y pagarlo se serializan; dos pedidos con la misma clave también), y que una salida
 * tenga UNA sola marca vigente lo impone la clave primaria de la tabla derivada de la base (dos marcas a la vez de la misma salida, aun contra gastos distintos: gana una y la otra recibe `SALIDA_YA_MARCADA`).
 * Auditoría `SALIDA_MARCADA_CON_GASTO` en la misma transacción (el gasto, la salida y el motivo; nunca el nombre de un tercero).
 */
export function armarMarcarSalidaConGasto(dependencias: DependenciasDeCompras) {
  return async function marcarSalidaConGasto(
    contexto: ContextoOperativo,
    entrada: EntradaDeMarcarSalidaConGasto,
  ): Promise<R<SalidaDeMarcarSalidaConGasto>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.salidaId) || !esUuid(entrada.comprobanteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    const huella = huellaDeLaMarca(entrada.salidaId, entrada.comprobanteId, motivo.valor);

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeMarcarSalidaConGasto>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, ["gastos.registrar"]);
          if (!permiso.ok) return permiso;
          const previa = await tx.marcasDeSalida.porClave(empresaId, entrada.clave);
          if (previa !== null) {
            if (
              previa.acto !== "MARCA" ||
              previa.salidaId !== entrada.salidaId ||
              previa.comprobanteId !== entrada.comprobanteId ||
              decidirPorHuella(previa.huella, huella) !== "REPETIDA"
            ) {
              return err("CLAVE_REUTILIZADA");
            }
            return ok({ marcaId: previa.id, yaExistia: true });
          }
          const comprobante = await tx.comprobantesDeProveedor.bloquear(
            empresaId,
            entrada.comprobanteId,
          );
          if (
            comprobante === null ||
            comprobante.clase !== "FACTURA" ||
            (await tx.gastos.periodoDe(empresaId, comprobante.id)) === null
          ) {
            return err("COMPROBANTE_NO_ENCONTRADO");
          }
          if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
          const alcanceDelGasto = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
          if (!alcanceDelGasto.ok) return alcanceDelGasto;
          const salida = await dependencias.salidasDeCaja?.obtener(tx, contexto, {
            salidaId: entrada.salidaId,
          });
          if (salida === null || salida === undefined) return err("SALIDA_NO_ENCONTRADA");
          const alcanceDeLaSalida = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            sucursalId(salida.sucursalId),
          );
          if (!alcanceDeLaSalida.ok) return alcanceDeLaSalida;
          const vigente = await tx.marcasDeSalida.vigenteDeLaSalida(empresaId, salida.id);
          if (vigente !== null) return err({ error: "SALIDA_YA_MARCADA", marcaId: vigente.id });
          const gasto = await gastoParaMarcar(tx, empresaId, comprobante);
          if (!salidaCumpleParaElGasto(salida, gasto)) return err("SALIDA_NO_CANDIDATA");
          const marcaId = await tx.marcasDeSalida.insertar(empresaId, {
            acto: "MARCA",
            salidaId: salida.id,
            comprobanteId: comprobante.id,
            anulaA: null,
            motivo: motivo.valor,
            clave: entrada.clave,
            huella,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "SALIDA_MARCADA_CON_GASTO",
            entidad: "comprobante_de_proveedor",
            entidadId: comprobante.id,
            despues: { marcaId, salidaId: salida.id, motivo: motivo.valor },
          });
          return ok({ marcaId, yaExistia: false });
        },
      ),
    );
  };
}
