import type { ContextoOperativo } from "../../../contexto/contexto";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { decidirPorHuella } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { huellaDeLaAnulacionDeLaMarca } from "../dominio/marca-de-salida";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAnularMarcaDeSalida = Readonly<{
  /** La genera la pantalla al abrirse: repetir el pedido no duplica la anulación. */
  clave: string;
  marcaId: string;
  motivo: string;
}>;

export type SalidaDeAnularMarcaDeSalida = Readonly<{
  anulacionId: string;
  /** La misma clave y el mismo contenido: no se escribió ni se auditó de nuevo. */
  yaExistia: boolean;
}>;

/**
 * ANULAR la marca «Esa salida ya tiene factura» (Compras, tramo GS-MARCA): un registro ESPEJO con motivo obligatorio (nada se borra: la marca queda con quién, cuándo y por qué) y la salida VUELVE al total del informe.
 * Guard `gastos.anular`; alcance sobre el gasto de la marca y sobre la sucursal de la salida. Se puede anular aunque el gasto ya esté anulado. Una marca ya anulada es `MARCA_YA_ANULADA` (anular dos veces deja UNA
 * anulación: la única `(empresa, anula_a)` de la base lo impone aun con dos pedidos a la vez). Lo que no es una marca (una anulación, una id de otra empresa) es `MARCA_NO_ENCONTRADA`.
 * Idempotencia: clave + huella (la marca y el motivo): repetir devuelve `yaExistia` sin escribir ni auditar; otro contenido con la misma clave, `CLAVE_REUTILIZADA`. Concurrencia: el gasto de la marca se bloquea (anular la marca,
 * marcar de nuevo y anular el gasto se serializan). Auditoría `MARCA_DE_SALIDA_ANULADA` en la misma transacción.
 */
export function armarAnularMarcaDeSalida(dependencias: DependenciasDeCompras) {
  return async function anularMarcaDeSalida(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularMarcaDeSalida,
  ): Promise<R<SalidaDeAnularMarcaDeSalida>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.marcaId)) return err("IDENTIFICADOR_INVALIDO");
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    const huella = huellaDeLaAnulacionDeLaMarca(entrada.marcaId, motivo.valor);

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularMarcaDeSalida>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, ["gastos.anular"]);
          if (!permiso.ok) return permiso;
          const previa = await tx.marcasDeSalida.porClave(empresaId, entrada.clave);
          if (previa !== null) {
            if (
              previa.acto !== "ANULACION" ||
              previa.anulaA !== entrada.marcaId ||
              decidirPorHuella(previa.huella, huella) !== "REPETIDA"
            ) {
              return err("CLAVE_REUTILIZADA");
            }
            return ok({ anulacionId: previa.id, yaExistia: true });
          }
          const marca = await tx.marcasDeSalida.porId(empresaId, entrada.marcaId);
          if (marca === null || marca.acto !== "MARCA") return err("MARCA_NO_ENCONTRADA");
          // El gasto de la marca se bloquea (también si está anulado): se serializa contra marcar de nuevo y contra anular el gasto.
          const comprobante = await tx.comprobantesDeProveedor.bloquear(
            empresaId,
            marca.comprobanteId,
          );
          if (comprobante === null) return err("MARCA_NO_ENCONTRADA");
          const alcanceDelGasto = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
          if (!alcanceDelGasto.ok) return alcanceDelGasto;
          const salida = await dependencias.salidasDeCaja?.obtener(tx, contexto, {
            salidaId: marca.salidaId,
          });
          if (salida === null || salida === undefined) return err("SALIDA_NO_ENCONTRADA");
          const alcanceDeLaSalida = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            sucursalId(salida.sucursalId),
          );
          if (!alcanceDeLaSalida.ok) return alcanceDeLaSalida;
          if ((await tx.marcasDeSalida.anulacionDe(empresaId, marca.id)) !== null) {
            return err("MARCA_YA_ANULADA");
          }
          const anulacionId = await tx.marcasDeSalida.insertar(empresaId, {
            acto: "ANULACION",
            salidaId: marca.salidaId,
            comprobanteId: marca.comprobanteId,
            anulaA: marca.id,
            motivo: motivo.valor,
            clave: entrada.clave,
            huella,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "MARCA_DE_SALIDA_ANULADA",
            entidad: "comprobante_de_proveedor",
            entidadId: marca.comprobanteId,
            despues: {
              anulacionId,
              marcaId: marca.id,
              salidaId: marca.salidaId,
              motivo: motivo.valor,
            },
          });
          return ok({ anulacionId, yaExistia: false });
        },
      ),
    );
  };
}
