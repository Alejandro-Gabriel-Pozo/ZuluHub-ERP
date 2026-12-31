import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId, type SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import type { TipoDeRenglon } from "../dominio/renglones-de-seccion";
import { autorizar, exigirSucursalAbierta, traducir } from "./comun";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

/** Dónde no se ofrece. Hoy solo UN local (dueño, 12/12/2026: «cada sucursal maneja su carta»); `EMPRESA` lo soporta la base pero el caso de uso lo rechaza. */
export type AlcanceDeNoOfrecer =
  Readonly<{ tipo: "SUCURSAL"; sucursalId: string }> | Readonly<{ tipo: "EMPRESA" }>;

export type EntradaDeNoOfrecerHoy = Readonly<{
  /** Un producto, o una familia (todos sus miembros vigentes). */
  renglon: Readonly<{ tipo: TipoDeRenglon; id: string }>;
  alcance: AlcanceDeNoOfrecer;
  /** El ESTADO que se quiere (no alterna): `true` = «hoy no ofrecemos esto»; `false` = «volver a ofrecer». */
  fuera: boolean;
}>;

export type SalidaDeNoOfrecerHoy = Readonly<{
  /** `true` si ya estaba así en todos los productos: no se escribió ni se auditó nada. */
  yaEstaba: boolean;
  /** Cuántos productos cambiaron de estado (cada uno con su auditoría). */
  cambiados: number;
}>;

/**
 * «No ofrecer hoy» / «Volver a ofrecer» (dueño, 12/12/2026: «poder decir, ok hoy no ofrecemos esto, tengamos o no stock»): saca un producto de la carta pública y del QR de UN local, sin tocar su sección, su lugar, su
 * ★ ni su familia, y SIN mirar el stock: la venta (POS), los conteos y la recepción de mercadería no cambian (la marca `fuera_de_vidriera`, 0174, es independiente de `oculto`). Fija un ESTADO por producto: repetirlo no
 * escribe ni audita (`yaEstaba`). Acción `vidrieras.marcar_disponibilidad` (los tres roles; el operador solo en SUS locales, como «Ocultar» en un local). El alcance `EMPRESA` se rechaza (error `ALCANCE_NO_SOPORTADO`,
 * que sale como el genérico): la base lo soporta, el producto no lo pide. El local tiene que existir y estar abierto. Un renglón de FAMILIA aplica a TODOS sus miembros vigentes en UNA transacción, con una
 * auditoría por producto cambiado. Cada producto se toma con `FOR UPDATE` en orden de id: dos «no ofrecer», o «no ofrecer» y «Ocultar» a la vez sobre el mismo producto, se ponen en fila (nunca dos filas ni un
 * estado a medias), y cada marca escribe SOLO su columna.
 */
export function armarNoOfrecerHoy(dependencias: DependenciasDeCatalogo) {
  return async function noOfrecerHoy(
    contexto: ContextoOperativo,
    entrada: EntradaDeNoOfrecerHoy,
  ): Promise<R<SalidaDeNoOfrecerHoy>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeNoOfrecerHoy>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, [
          "vidrieras.marcar_disponibilidad",
        ]);
        if (!permiso.ok) return permiso;
        if (entrada.alcance.tipo !== "SUCURSAL") return err("ALCANCE_NO_SOPORTADO");
        if (
          !esUuid(entrada.alcance.sucursalId) ||
          !esUuid(entrada.renglon.id) ||
          (entrada.renglon.tipo !== "PRODUCTO" && entrada.renglon.tipo !== "FAMILIA")
        )
          return err("IDENTIFICADOR_INVALIDO");
        const sucursal: SucursalId = sucursalId(entrada.alcance.sucursalId);
        const local = await exigirSucursalAbierta(tx, contexto, sucursal);
        if (!local.ok) return local;

        let productos: readonly string[];
        if (entrada.renglon.tipo === "FAMILIA") {
          const familia = await tx.familias.bloquear(empresaId, entrada.renglon.id);
          if (familia === null) return err("FAMILIA_NO_ENCONTRADA");
          const miembros = await tx.familias.miembrosVigentes(empresaId, familia.id);
          productos = miembros.map((m) => m.productoId);
        } else {
          productos = [entrada.renglon.id];
        }
        // En orden de id: dos pedidos que comparten productos los toman en el mismo orden (sin abrazo mortal).
        const ordenados = [...new Set(productos)].sort();

        let cambiados = 0;
        for (const productoId of ordenados) {
          const producto = await tx.productos.bloquear(empresaId, productoId);
          if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
          const actual = await tx.disponibilidadDeProductos.bloquear(
            empresaId,
            producto.id,
            sucursal,
          );
          if ((actual?.fueraDeCarta ?? false) === entrada.fuera) continue;
          const fijada = await tx.disponibilidadDeProductos.fijarFueraDeCarta(empresaId, {
            productoId: producto.id,
            sucursalId: sucursal,
            fuera: entrada.fuera,
            actualizadoPor: contexto.personaId,
            actualizadoEn: contexto.ahora,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: contexto.personaId,
            accion: entrada.fuera ? "PRODUCTO_FUERA_DE_LA_CARTA" : "PRODUCTO_VUELTO_A_LA_CARTA",
            entidad: "producto",
            entidadId: producto.id,
            antes: { fueraDeCarta: actual?.fueraDeCarta ?? false, sucursalId: sucursal },
            despues: { fueraDeCarta: fijada.fueraDeCarta, sucursalId: sucursal },
          });
          cambiados += 1;
        }
        return ok({ yaEstaba: cambiados === 0, cambiados });
      },
    );
    return traducir(resultado);
  };
}
