import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esClaseDeUso, puedeCambiarDeClase } from "../dominio/clases";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeCambiarClaseDeProducto = Readonly<{
  productoId: string;
  /** La clase que se quiere: VENDIBLE o REVENTA. Es un ESTADO, no un alternar: repetirla no cambia nada. */
  claseNueva: string;
  versionEsperada: number;
}>;

export type SalidaDeCambiarClaseDeProducto = Readonly<{
  version: number;
  /** El producto ya tenía esa clase: no se escribió ni se auditó nada. */
  yaEstaba: boolean;
}>;

/**
 * Pasar un producto de VENDIBLE a REVENTA o de REVENTA a VENDIBLE (decisión del dueño, 11/12/2026, «Sí, aprobadas las tres»). Guard `productos.editar` con alcance TODAS (sin permiso nuevo). Toma el
 * producto con `FOR UPDATE`, así dos cambios a la vez se ponen en fila y el último estado pedido gana. Solo esas dos clases se cambian entre sí: cualquier otra, o cualquier otro destino, es
 * `CLASE_INVALIDA`. Repetición (`yaEstaba`): si el producto ya tiene la clase pedida devuelve lo vigente sin escribir ni auditar, aunque la versión esperada sea vieja. Si no, compara
 * `versionEsperada` (`VERSION_DESACTUALIZADA`) y cambia la clase.
 *
 * La regla de QUÉ ata a un producto a su clase (stock, receta, consumo de una opción, compras, producción abierta, cuenta abierta) NO está acá: vive UNA vez, en la base
 * (`producto_clase_atada` y el disparador `producto_validar`, migración 0170), porque los módulos de stock, compras, ventas y producción no se leen entre sí. Si algo lo ata, la base rechaza el UPDATE
 * (`producto_clase_con_dependencias`) y el caso de uso devuelve `CLASE_CON_DEPENDENCIAS` sin escribir nada. Al pasar a REVENTA el control de stock NO se activa solo.
 * Audita `PRODUCTO_CLASE_CAMBIADA` (quién, cuándo, de qué a qué) en la misma transacción.
 */
export function armarCambiarClaseDeProducto(dependencias: DependenciasDeCatalogo) {
  return async function cambiarClaseDeProducto(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarClaseDeProducto,
  ): Promise<R<SalidaDeCambiarClaseDeProducto>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambiarClaseDeProducto>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["productos.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!esUuid(entrada.productoId)) return err("PRODUCTO_NO_ENCONTRADO");
        const actual = await tx.productos.bloquear(empresaId, entrada.productoId);
        if (actual === null) return err("PRODUCTO_NO_ENCONTRADO");
        if (
          !esClaseDeUso(entrada.claseNueva) ||
          !puedeCambiarDeClase(actual.claseDeUso, entrada.claseNueva)
        ) {
          return err("CLASE_INVALIDA");
        }
        if (actual.claseDeUso === entrada.claseNueva) {
          return ok({ version: actual.version, yaEstaba: true });
        }
        if (!actual.activo) return err("PRODUCTO_INACTIVO");
        if (entrada.versionEsperada !== actual.version) return err("VERSION_DESACTUALIZADA");
        const cambiado = await tx.productos.cambiarClase(empresaId, actual.id, entrada.claseNueva);
        if (cambiado === null) return err("PRODUCTO_NO_ENCONTRADO");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "PRODUCTO_CLASE_CAMBIADA",
          entidad: "producto",
          entidadId: actual.id,
          antes: { claseDeUso: actual.claseDeUso, version: actual.version },
          despues: { claseDeUso: cambiado.claseDeUso, version: cambiado.version },
        });
        return ok({ version: cambiado.version, yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}
