import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { contenidoDesdeEntrada, type EntradaDeContenido } from "../dominio/contenido";
import { sePuedeEditar } from "../dominio/estados";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import {
  dejarConstancia,
  esId,
  esVersion,
  huellaDelContenido,
  prepararCaso,
  presupuestoBloqueado,
  type R,
} from "./comun";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

/** El tope de revisiones de un borrador (el CHECK de 0216). */
const MAXIMO_DE_REVISIONES = 1000;

export type EntradaDeEditarPresupuesto = Readonly<{
  presupuestoId: string;
  versionEsperada: number;
  contenido: EntradaDeContenido;
}>;
export type SalidaDeCambio = Readonly<{ presupuesto: Presupuesto; yaEstaba: boolean }>;

/** La huella de lo que HOY dice el presupuesto, armada con la misma forma canónica que la de un pedido. */
async function huellaVigente(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  p: Presupuesto,
): Promise<string> {
  const detalle = await tx.presupuestos.detalle(contexto.empresaId, p.id, p.revision);
  const vigente = contenidoDesdeEntrada({
    parteId: p.parteId,
    modoDePrecio: p.modoDePrecio,
    validezHasta: p.validezHasta,
    titulo: p.titulo,
    subtitulo: p.subtitulo,
    destinatario: p.destinatario,
    servicioDesde: p.servicioDesde,
    servicioHasta: p.servicioHasta,
    secciones: detalle.secciones.map((s, i) => ({
      ...s,
      renglones: detalle.renglones.filter((r) => r.seccion === i + 1),
    })),
  });
  // Lo guardado pasó por esta misma validación: si no pasa, hay un dato que la aplicación no escribió y no se sigue a ciegas.
  if (!vigente.ok) throw new Error(`el contenido guardado no es válido: ${vigente.error}`);
  return huellaDelContenido(vigente.valor);
}

/**
 * Editar un BORRADOR (guards `presupuestos.preparar` y `presupuestos.ajustar_precio`): escribe una revisión nueva; las anteriores quedan. Con la versión esperada (`VERSION_DESACTUALIZADA` si otro lo cambió). Repetición
 * (`SIN_CAMBIOS`): pedir lo que ya dice devuelve lo vigente, aunque la versión sea vieja, sin escribir ni auditar.
 */
export function armarEditarPresupuesto(dependencias: DependenciasDePresupuestos) {
  return async function editarPresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarPresupuesto,
  ): Promise<R<SalidaDeCambio>> {
    if (!esId(entrada.presupuestoId) || !esId(entrada.contenido.parteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const contenido = contenidoDesdeEntrada(entrada.contenido);
    if (!contenido.ok) return contenido;
    const nuevo = contenido.valor;
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambio>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          accionesDeCaso(DECLARACIONES.editarPresupuesto),
        );
        if (!previo.ok) return previo;
        const actual = await presupuestoBloqueado(tx, contexto, entrada.presupuestoId);
        if (!actual.ok) return actual;
        const presupuesto = actual.valor;
        if (!sePuedeEditar(presupuesto.estado)) return err("ESTADO_NO_LO_PERMITE");
        if ((await huellaVigente(tx, contexto, presupuesto)) === huellaDelContenido(nuevo)) {
          return ok({ presupuesto, yaEstaba: true });
        }
        if (presupuesto.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        if (presupuesto.revision >= MAXIMO_DE_REVISIONES) return err("DEMASIADAS_REVISIONES");
        // La base comprueba el cliente solo en el alta: al editar se comprueba acá.
        if (!(await tx.presupuestos.esCliente(contexto.empresaId, nuevo.parteId))) {
          return err("CLIENTE_INVALIDO");
        }
        const editado = await tx.presupuestos.editar(contexto.empresaId, presupuesto, nuevo);
        if (editado === null) return err("VERSION_DESACTUALIZADA");
        await tx.presupuestos.insertarDetalle(
          contexto.empresaId,
          { id: editado.id, sucursalId: editado.sucursalId, revision: editado.revision },
          nuevo,
        );
        await dejarConstancia(tx, contexto, previo.valor.persona, "PRESUPUESTO_EDITADO", editado, {
          total: presupuesto.total,
          parteId: presupuesto.parteId,
          revision: presupuesto.revision,
        });
        return ok({ presupuesto: editado, yaEstaba: false });
      },
    );
  };
}
