import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirSucursalAbierta, traducir } from "./comun";
import { exigirLaPerilla } from "./contenido-de-conjunto";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeSaleEnLaCarta = Readonly<{
  /** La promoción. */
  productoId: string;
  /** El local cuya carta se toca (la persona maneja la carta de cada local). */
  sucursalId: string;
  /** El ESTADO que se quiere (no alterna): `true` = «Sale en la carta»; `false` = deja de salir. */
  sale: boolean;
  /** La sección de la carta en que sale. */
  seccionId: string;
}>;

export type SalidaDeSaleEnLaCarta = Readonly<{
  /** `true` si ya estaba así: no se escribió ni se auditó nada. */
  yaEstaba: boolean;
}>;

/**
 * «Sale en la carta» (E8-T10, PR-E3; dueño, 19/12/2026): prende o apaga que una promoción aparezca en la carta pública de UN local, en la sección que se elige. Fija un ESTADO (no alterna):
 * repetir lo mismo no escribe ni audita (`yaEstaba`). Exige `productos.editar` Y `productos.cambiar_precio` (dueño, 19/12/2026: poner una promoción a la vista es decidir lo que se vende y a
 * qué precio), un local abierto y dentro del alcance de quien pide, una promoción de la empresa y, para prenderla, la perilla `conjuntos` del plan y una sección activa. Apagarla no exige la
 * perilla (una baja de plan no deja la promoción colgada a la vista). Un combo nace APAGADO: sin fila no sale. La promoción y la fila se toman con `FOR UPDATE` (en ese orden): dos cambios
 * a la vez se ponen en fila y nunca quedan dos filas ni un estado a medias. El cambio de estado o de sección se audita en la MISMA transacción (condición del dueño). Nada se borra.
 */
export function armarCambiarSaleEnLaCarta(dependencias: DependenciasDeCatalogo) {
  return async function cambiarSaleEnLaCarta(
    contexto: ContextoOperativo,
    entrada: EntradaDeSaleEnLaCarta,
  ): Promise<R<SalidaDeSaleEnLaCarta>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeSaleEnLaCarta>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, [
          "productos.editar",
          "productos.cambiar_precio",
        ]);
        if (!permiso.ok) return permiso;
        // El cambio es de una persona: sin ella no hay a quién atribuirlo (la auditoría y la fila la exigen).
        if (contexto.personaId === null) return err("SIN_PERMISO");
        if (
          !esUuid(entrada.productoId) ||
          !esUuid(entrada.sucursalId) ||
          !esUuid(entrada.seccionId)
        ) {
          return err("IDENTIFICADOR_INVALIDO");
        }
        const sucursal = sucursalId(entrada.sucursalId);
        const local = await exigirSucursalAbierta(tx, contexto, sucursal);
        if (!local.ok) return local;
        const combo = await tx.conjuntos.bloquear(empresaId, entrada.productoId);
        if (combo === null) return err("PRODUCTO_NO_ENCONTRADO");
        const actual = await tx.conjuntosEnLaCarta.bloquear(empresaId, sucursal, combo.id);
        // Apagar lo que ya está apagado (o nunca se prendió) no escribe nada.
        if (!entrada.sale && (actual === null || !actual.sale)) return ok({ yaEstaba: true });
        if (entrada.sale) {
          const perilla = await exigirLaPerilla(tx, contexto);
          if (!perilla.ok) return perilla;
          const secciones = await tx.seccionesDeCarta.todas(empresaId);
          const seccion = secciones.find((s) => s.id === entrada.seccionId);
          if (seccion === undefined || !seccion.activa) return err("SECCION_NO_ENCONTRADA");
          if (actual !== null && actual.sale && actual.seccionId === entrada.seccionId) {
            return ok({ yaEstaba: true });
          }
        }
        const fijada = await tx.conjuntosEnLaCarta.fijar(empresaId, {
          sucursalId: sucursal,
          productoId: combo.id,
          seccionId: entrada.sale ? entrada.seccionId : (actual?.seccionId ?? entrada.seccionId),
          sale: entrada.sale,
          actualizadoPor: contexto.personaId,
          actualizadoEn: contexto.ahora,
        });
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: entrada.sale ? "PROMOCION_SALE_EN_LA_CARTA" : "PROMOCION_FUERA_DE_LA_CARTA",
          entidad: "producto",
          entidadId: combo.id,
          antes: {
            sale: actual?.sale ?? false,
            seccionId: actual?.seccionId ?? null,
            sucursalId: sucursal,
          },
          despues: { sale: fijada.sale, seccionId: fijada.seccionId, sucursalId: sucursal },
        });
        return ok({ yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}
