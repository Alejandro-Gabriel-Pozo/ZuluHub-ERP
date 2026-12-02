import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { validarMarcaDeGuia } from "../dominio/grupo-en-la-guia";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeMarcarGrupoEnLaGuia = Readonly<{
  productoId: string;
  grupoId: string;
  /** El ESTADO que se quiere (no «alternar»): `true` pone el grupo en la guía de la carta, `false` lo saca. */
  enLaGuia: boolean;
  /** La versión del conjunto de opciones que la pantalla tenía al abrir (`version_de_opciones` del producto). */
  versionDeOpcionesEsperada: number;
}>;
export type SalidaDeMarcarGrupoEnLaGuia = Readonly<{
  versionDeOpciones: number;
  yaEstaba: boolean;
}>;

/**
 * Poner un grupo de un producto en la guía de la carta, o sacarlo (0127; dueño, 02/12/2026: la guía se arma SOLO con los grupos marcados). Acción `opciones.editar`, alcance
 * TODAS. Toma el producto y el grupo `FOR UPDATE` (dos marcas a la vez se ponen en fila) y compara `versionDeOpcionesEsperada`. Un grupo de tamaño nunca se pone
 * (`GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA`, y la base lo repite con un CHECK) ni uno desactivado (`GRUPO_INACTIVO`). Pide el ESTADO deseado: si el grupo ya está así es `yaEstaba`, sin
 * escribir ni auditar (aunque la versión sea vieja: repetir lo ya aplicado). Sube la versión de las opciones del producto y audita en la misma transacción. NO toca el
 * nombre, las opciones, el recargo, el consumo ni el precio del grupo.
 */
export function armarMarcarGrupoEnLaGuia(dependencias: DependenciasDeCatalogo) {
  return async function marcarGrupoEnLaGuia(
    contexto: ContextoOperativo,
    entrada: EntradaDeMarcarGrupoEnLaGuia,
  ): Promise<R<SalidaDeMarcarGrupoEnLaGuia>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeMarcarGrupoEnLaGuia>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["opciones.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!esUuid(entrada.productoId) || !esUuid(entrada.grupoId))
          return err("IDENTIFICADOR_INVALIDO");
        if (typeof entrada.enLaGuia !== "boolean") return err("IDENTIFICADOR_INVALIDO");
        const producto = await tx.productos.bloquear(empresaId, entrada.productoId);
        if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
        const grupo = await tx.opciones.grupoEnLaGuia(empresaId, producto.id, entrada.grupoId);
        if (grupo === null) return err("GRUPO_NO_ENCONTRADO");
        if (grupo.apareceEnLaGuia === entrada.enLaGuia)
          return ok({ versionDeOpciones: producto.versionDeOpciones, yaEstaba: true });
        const marca = validarMarcaDeGuia(grupo, entrada.enLaGuia);
        if (!marca.ok) return marca;
        if (entrada.versionDeOpcionesEsperada !== producto.versionDeOpciones)
          return err("OPCIONES_DESACTUALIZADAS");
        const escrito = await tx.opciones.marcarGrupoEnLaGuia(
          empresaId,
          grupo.id,
          entrada.enLaGuia,
        );
        if (!escrito) return err("GRUPO_NO_ENCONTRADO");
        const subido = await tx.productos.subirVersionDeOpciones(empresaId, producto.id);
        if (subido === null) return err("PRODUCTO_NO_ENCONTRADO");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: entrada.enLaGuia ? "GRUPO_MARCADO_EN_LA_GUIA" : "GRUPO_SACADO_DE_LA_GUIA",
          entidad: "grupo_de_elecciones",
          entidadId: grupo.id,
          antes: {
            apareceEnLaGuia: grupo.apareceEnLaGuia,
            versionDeOpciones: producto.versionDeOpciones,
          },
          despues: {
            apareceEnLaGuia: entrada.enLaGuia,
            versionDeOpciones: subido.versionDeOpciones,
          },
        });
        return ok({ versionDeOpciones: subido.versionDeOpciones, yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}
