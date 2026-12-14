import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Dato } from "../../../puertos/sin-secretos";
import {
  validarFotoDeProducto,
  type DependenciasDeCatalogo,
  type ErrorDeCatalogo,
  type TxDeCatalogo,
} from "../../catalogo/publico";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import { exigirCuentaDelLogo, mismoLogo } from "./cuenta-del-logo";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeEditarFotoDeProducto = Readonly<{
  productoId: string;
  versionEsperada: number;
  /** Ausente conserva lo guardado; `null` la quita. Ya en PARTES (nunca como dirección pegada: eso lo lee `leerDireccionPegada`, afuera del dominio). */
  foto?: PartesDeDireccion | null | undefined;
  /** Si la foto se muestra en la carta, aparte del «Ocultar» del producto. Ausente conserva lo guardado. */
  fotoVisible?: boolean | undefined;
}>;
export type SalidaDeEditarFotoDeProducto = Readonly<{ version: number }>;

/** Las partes de una foto, para la auditoría (nunca la dirección pegada; igual que el logo y la portada de la carta). */
const partesParaAuditoria = (p: PartesDeDireccion | null): Dato =>
  p === null
    ? null
    : {
        proveedor: p.proveedor,
        cuenta: p.cuenta,
        idPublico: p.idPublico,
        version: p.version,
        extension: p.extension,
      };

/**
 * La foto de un producto en la carta en línea (DEC-CAT-044): caso de uso APARTE de la ficha de datos (`editarProducto`, del catálogo), igual que
 * «Ocultar» (`ocultarProducto`) — es presentación de la carta, no un dato del producto (dueño, 13/12/2026). Mudado de `catalogo` a `carta` (separación
 * de la carta, decisión del dueño: ver el registro de decisiones, familia CAT), con el mismo patrón que usó #924 para
 * `editarSeccionDeCartaDeProducto`: opera sobre la MISMA transacción del catálogo (`TxDeCatalogo`, por `catalogo/publico.ts`; no hay Tx propia de
 * carta), mismo permiso y misma auditoría que tenía ahí.
 *
 * Repetición (`SIN_CAMBIOS`): si lo pedido ya es lo guardado devuelve lo vigente sin escribir ni auditar aunque la versión esperada sea vieja. Una
 * foto nueva o cambiada anota su cuenta sola si todavía no figura (misma regla del logo de la carta, 0102); una cuenta retirada la rechaza, sin tocar
 * lo que no cambia.
 *
 * El cuerpo, DENTRO de la transacción de quien llama (mismo patrón que `editarProductoEnTx` de catálogo y que `editarSeccionDeCartaDeProductoEnTx` de
 * carta): sin traducir (lo hace quien abrió la transacción, al salir).
 */
export async function editarFotoDeProductoEnTx(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  entrada: EntradaDeEditarFotoDeProducto,
  reglas: ReglasDeEmpresa,
): Promise<R<SalidaDeEditarFotoDeProducto>> {
  const { empresaId } = contexto;
  const permiso = await autorizar(tx, contexto, reglas, ["productos.editar"]);
  if (!permiso.ok) return permiso;
  const alcance = await exigirAlcanceTotal(tx, contexto);
  if (!alcance.ok) return alcance;
  const actual = await tx.productos.bloquear(empresaId, entrada.productoId);
  if (actual === null) return err("PRODUCTO_NO_ENCONTRADO");
  if (!actual.activo) return err("PRODUCTO_INACTIVO");
  const fotoPedida = entrada.foto === undefined ? actual.foto : entrada.foto;
  const validada = validarFotoDeProducto(actual.claseDeUso, fotoPedida);
  if (!validada.ok) return validada;
  const fotoVisible = entrada.fotoVisible ?? actual.fotoVisible;
  if (mismoLogo(actual.foto, validada.valor) && actual.fotoVisible === fotoVisible) {
    return ok({ version: actual.version });
  }
  if (entrada.versionEsperada !== actual.version) return err("VERSION_DESACTUALIZADA");
  const cuenta = await exigirCuentaDelLogo(tx, contexto, validada.valor, actual.foto);
  if (!cuenta.ok) return cuenta;
  const editado = await tx.productos.actualizarFoto(empresaId, actual.id, actual.version, {
    foto: validada.valor,
    fotoVisible,
  });
  if (editado === null) return err("VERSION_DESACTUALIZADA");
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: contexto.personaId,
    accion: "PRODUCTO_FOTO_EDITADA",
    entidad: "producto",
    entidadId: actual.id,
    antes: { foto: partesParaAuditoria(actual.foto), fotoVisible: actual.fotoVisible },
    despues: { foto: partesParaAuditoria(validada.valor), fotoVisible },
  });
  return ok({ version: editado.version });
}

/** El mismo caso de uso con su propia transacción, para quien lo llame solo (y para las pruebas). */
export function armarEditarFotoDeProducto(dependencias: DependenciasDeCatalogo) {
  return async function editarFotoDeProducto(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarFotoDeProducto,
  ): Promise<R<SalidaDeEditarFotoDeProducto>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      editarFotoDeProductoEnTx(tx, contexto, entrada, dependencias.reglas),
    );
    return traducir(resultado);
  };
}
