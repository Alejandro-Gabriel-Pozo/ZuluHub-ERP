import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claveDeNombre,
  esUuid,
  seccionDeCartaId,
  vendeLaClase,
  type DependenciasDeCatalogo,
  type ErrorDeCatalogo,
  type FichaValida,
  type SeccionDeCartaId,
  type TxDeCatalogo,
} from "../../catalogo/publico";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeEditarSeccionDeCartaDeProducto = Readonly<{
  productoId: string;
  versionEsperada: number;
  /** La sección que se quiere (no alterna): `null` o vacío (como en la ficha: lo vacío borra) lo saca de toda sección (no se desactiva ni se borra). */
  seccionDeCartaId: string | null;
}>;

/** `null` o vacío (después de recortar) es «sin sección»: misma regla que `opcional` del dominio del producto. */
const seccionPedida = (v: string | null): string | null => {
  if (v === null) return null;
  const recortado = v.trim();
  return recortado === "" ? null : recortado;
};

export type SalidaDeEditarSeccionDeCartaDeProducto = Readonly<{
  /** `true` si ya estaba en esa sección (o ya no tenía ninguna): no se escribió ni se auditó nada. */
  yaEstaba: boolean;
  version: number;
}>;

/**
 * A qué sección de la carta pertenece un producto (separación de la carta, decisión del dueño: ver el registro de decisiones, familia CAT). Antes era un campo más
 * de `editarProducto` (catálogo); ahora es su propio caso de uso, con el mismo permiso que tenía (`productos.editar`: SUPUESTO (DEC-CAT-046), no se crea un permiso nuevo para esto en
 * esta tarea). Lo llaman tanto la ficha del producto («Guardar», en la MISMA transacción que `editarProductoEnTx`, por `guardarLaFichaDeProducto`) como «Agregar»/«Quitar» de la pantalla de
 * secciones: ninguna de las dos reimplementa la regla, las dos llaman a este caso de uso.
 *
 * Pide el ESTADO deseado (no alterna): si el producto ya está en esa sección (o ya no tiene ninguna) es `yaEstaba`, sin escribir ni auditar, aunque la versión esperada
 * sea vieja. El producto se toma con `FOR UPDATE` (se serializa con cualquier otro comando sobre el mismo producto, igual que `editarProducto`). Solo clases que SE
 * VENDEN pueden tener sección (`PRODUCTO_NO_VENDIBLE`, igual que `destacarRenglon`); la sección destino, si no es `null`, tiene que existir y estar activa
 * (`SECCION_NO_ENCONTRADA`). El resto de la ficha (nombre, código, alícuota…) no se toca: se reescribe tal cual estaba.
 *
 * El cuerpo, DENTRO de la transacción de quien llama (mismo patrón que `editarProductoEnTx` de catálogo y que `emitirFacturaDeOrigenEnTx` de
 * fiscal): sin traducir (lo hace quien abrió la transacción, al salir).
 */
export async function editarSeccionDeCartaDeProductoEnTx(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeEditarSeccionDeCartaDeProducto,
  reglas: ReglasDeEmpresa,
): Promise<R<SalidaDeEditarSeccionDeCartaDeProducto>> {
  const { empresaId } = contexto;
  const permiso = await autorizar(tx, contexto, reglas, ["productos.editar"]);
  if (!permiso.ok) return permiso;
  const alcance = await exigirAlcanceTotal(tx, contexto);
  if (!alcance.ok) return alcance;
  if (!esUuid(entrada.productoId)) return err("PRODUCTO_NO_ENCONTRADO");
  const pedida = seccionPedida(entrada.seccionDeCartaId);
  if (pedida !== null && !esUuid(pedida)) return err("SECCION_NO_ENCONTRADA");
  const actual = await tx.productos.bloquear(empresaId, entrada.productoId);
  if (actual === null) return err("PRODUCTO_NO_ENCONTRADO");
  if (!actual.activo) return err("PRODUCTO_INACTIVO");
  const destino: SeccionDeCartaId | null = pedida === null ? null : seccionDeCartaId(pedida);
  if (destino === actual.seccionDeCartaId) return ok({ yaEstaba: true, version: actual.version });
  if (destino !== null && !vendeLaClase(actual.claseDeUso)) return err("PRODUCTO_NO_VENDIBLE");
  if (destino !== null) {
    const encontrada = await tx.productos.obtenerSeccion(empresaId, destino);
    if (encontrada === null || !encontrada.activa) return err("SECCION_NO_ENCONTRADA");
  }
  if (entrada.versionEsperada !== actual.version) return err("VERSION_DESACTUALIZADA");
  const ficha: FichaValida = {
    nombre: actual.nombre,
    nombreClave: claveDeNombre(actual.nombre),
    nombreDeCocina: actual.nombreDeCocina,
    descripcionEnCarta: actual.descripcionEnCarta,
    codigo: actual.codigo,
    codigoDeBarras: actual.codigoDeBarras,
    alicuota: actual.alicuota,
    seccionDeCartaId: destino,
  };
  const editado = await tx.productos.actualizarFicha(empresaId, actual.id, actual.version, ficha);
  if (editado === null) return err("VERSION_DESACTUALIZADA");
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: "PRODUCTO_SECCION_DE_CARTA_CAMBIADA",
    entidad: "producto",
    entidadId: actual.id,
    antes: { seccionDeCartaId: actual.seccionDeCartaId },
    despues: { seccionDeCartaId: destino },
  });
  return ok({ yaEstaba: false, version: editado.version });
}

/** El mismo caso de uso con su propia transacción, para «Agregar»/«Quitar» de la pantalla de secciones (y para las pruebas). */
export function armarEditarSeccionDeCartaDeProducto(dependencias: DependenciasDeCatalogo) {
  return async function editarSeccionDeCartaDeProducto(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarSeccionDeCartaDeProducto,
  ): Promise<R<SalidaDeEditarSeccionDeCartaDeProducto>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      editarSeccionDeCartaDeProductoEnTx(tx, contexto, entrada, dependencias.reglas),
    );
    return traducir(resultado);
  };
}
