import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claveDelNombreEnLaFamilia,
  nombreEnLaFamiliaDesdeTexto,
} from "../../../primitivas/texto/nombre-en-la-familia";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeCambiarNombreEnLaFamilia = Readonly<{
  familiaId: string;
  productoId: string;
  versionEsperada: number;
  /** El ESTADO que se quiere: el nombre, o `null` para dejar el nombre completo. */
  nombreEnLaFamilia: string | null;
}>;
export type SalidaDeCambiarNombreEnLaFamilia = Readonly<{ version: number; yaEstaba: boolean }>;

export type NombreEnLaFamilia = Readonly<{ nombre: string; clave: string }>;

/** El nombre dentro de la familia, validado y con su clave de comparación, o `NOMBRE_EN_FAMILIA_INVALIDO`. */
export function nombreEnLaFamiliaConClave(
  texto: string,
): Resultado<NombreEnLaFamilia, "NOMBRE_EN_FAMILIA_INVALIDO"> {
  const nombre = nombreEnLaFamiliaDesdeTexto(texto);
  if (!nombre.ok) return err("NOMBRE_EN_FAMILIA_INVALIDO");
  return ok({ nombre: nombre.valor, clave: claveDelNombreEnLaFamilia(nombre.valor) });
}

/**
 * Poner, cambiar o quitar el nombre de un producto DENTRO de la familia (FAM-1; dueño, 10/12/2026). Solo para mostrar en la carta y el POS: nada del producto cambia. Acción `productos.editar`, alcance TODAS.
 * Pide el ESTADO («se llama así» o `null` = se ve el nombre completo): si ya está así, `yaEstaba` sin escribir ni auditar, aunque la versión esperada sea vieja. Con la familia bloqueada, controla la versión
 * (`VERSION_DESACTUALIZADA`), que el producto sea miembro vigente (`PRODUCTO_NO_EN_LA_FAMILIA`) y que otro miembro no use ya ese nombre sin distinguir mayúsculas (`NOMBRE_EN_FAMILIA_REPETIDO`; la base lo
 * impone también, por si dos llegan a la vez). Sube la versión de la familia y audita antes y después en la misma transacción.
 */
export function armarCambiarNombreEnLaFamilia(dependencias: DependenciasDeCatalogo) {
  return async function cambiarNombreEnLaFamilia(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarNombreEnLaFamilia,
  ): Promise<R<SalidaDeCambiarNombreEnLaFamilia>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambiarNombreEnLaFamilia>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["productos.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!esUuid(entrada.familiaId) || !esUuid(entrada.productoId))
          return err("IDENTIFICADOR_INVALIDO");
        if (!Number.isInteger(entrada.versionEsperada) || entrada.versionEsperada < 1)
          return err("VERSION_DESACTUALIZADA");
        const deseado =
          entrada.nombreEnLaFamilia === null
            ? ok(null)
            : nombreEnLaFamiliaConClave(entrada.nombreEnLaFamilia);
        if (!deseado.ok) return deseado;
        const familia = await tx.familias.bloquear(empresaId, entrada.familiaId);
        if (familia === null) return err("FAMILIA_NO_ENCONTRADA");
        const vigentes = await tx.familias.miembrosVigentes(empresaId, familia.id);
        const miembro = vigentes.find((m) => m.productoId === entrada.productoId);
        if (miembro === undefined) return err("PRODUCTO_NO_EN_LA_FAMILIA");
        if (miembro.nombreEnLaFamilia === (deseado.valor?.nombre ?? null))
          return ok({ version: familia.version, yaEstaba: true });
        if (familia.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        if (
          deseado.valor !== null &&
          (await tx.familias.nombreEnLaFamiliaEnUso(empresaId, {
            familiaId: familia.id,
            clave: deseado.valor.clave,
            exceptoProductoId: entrada.productoId,
          }))
        )
          return err("NOMBRE_EN_FAMILIA_REPETIDO");
        const cambiado = await tx.familias.cambiarNombreEnLaFamilia(empresaId, {
          familiaId: familia.id,
          productoId: entrada.productoId,
          nombre: deseado.valor,
        });
        if (!cambiado) return err("VERSION_DESACTUALIZADA");
        const nueva = await tx.familias.tocar(empresaId, familia.id);
        if (nueva === null) return err("FAMILIA_NO_ENCONTRADA");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "NOMBRE_EN_FAMILIA_CAMBIADO",
          entidad: "familia_de_producto",
          entidadId: familia.id,
          antes: { productoId: entrada.productoId, nombreEnLaFamilia: miembro.nombreEnLaFamilia },
          despues: {
            productoId: entrada.productoId,
            nombreEnLaFamilia: deseado.valor?.nombre ?? null,
          },
        });
        return ok({ version: nueva.version, yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}
