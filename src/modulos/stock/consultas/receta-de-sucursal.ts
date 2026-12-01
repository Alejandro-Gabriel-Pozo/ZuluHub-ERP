import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { fichaDeLaVersion, type FichaDeReceta } from "../casos-de-uso/lectura-de-recetas";
import { esUuid } from "../persistencia/filas";
import { type Lector, type RDeConsulta } from "./comun";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import { veLosCostos } from "./recetas-para-pantalla";

/**
 * La receta de un producto tal como rige en una SUCURSAL (receta propia por sucursal, CYN 74): la propia más reciente si no está vacía; si no, la de la central.
 * Con lo que la pantalla necesita para decidir qué mostrar y ofrecer, todo calculado acá (el aviso «la central cambió» no se escribe en ningún lado).
 */
export type RecetaDeSucursal = Readonly<{
  producto: Readonly<{
    id: string;
    nombre: string;
    claseDeUso: "VENDIBLE" | "ELABORADO";
    activo: boolean;
  }>;
  /** Cuál rige hoy en la sucursal. */
  rige: "CENTRAL" | "PROPIA";
  /** El número de la ÚLTIMA versión de la central (también la que la retiró); 0 si nunca tuvo. Es el `origenNumero` que se manda al guardar una propia. */
  ultimaCentral: number;
  /** El número de la ÚLTIMA versión propia de la sucursal (también la vacía); 0 si nunca tuvo. Es la `versionEsperada` de guardar o volver a la central. */
  ultimaPropia: number;
  /** De qué versión de la central nació la propia que rige; `null` si rige la central. */
  origenNumero: number | null;
  /** Rige una propia y la central tiene una versión más nueva que aquella de la que nació. */
  centralCambio: boolean;
  /** Con `composiciones.editar` y alcance sobre TODAS las sucursales: puede guardar la receta de la central. Es solo la ayuda que decide qué botones se ofrecen: guardar vuelve a pasar por el guard. */
  puedeEditarLaCentral: boolean;
  /** Con `composiciones.editar` (la sucursal ya está en su alcance): puede guardar la propia de esta sucursal y volver a la central. Ayuda para los botones; el guard decide al guardar. */
  puedeEditarLaPropia: boolean;
  /** La ficha de la versión que rige (con costos solo con `costos.ver`, calculados con la receta de esta sucursal); `null` si no hay receta que rija (nunca tuvo o la central la retiró). */
  ficha: FichaDeReceta | null;
}>;

/**
 * Mirar es de quien puede mirar stock (`stock.ver`) y tiene la sucursal en su alcance: una sucursal fuera del alcance o mal escrita es indistinguible de un producto que no existe (`null`; una de
 * otra empresa no tiene recetas propias que ver: la RLS). La sucursal la pone el servidor, nunca el navegador.
 */
export function armarConsultaDeRecetaDeSucursal(leer: Lector, reglas: ReglasDeEmpresa) {
  const veCostos = veLosCostos(reglas);
  return {
    recetaDeSucursal: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ productoId: string; sucursalId: string }>,
    ): Promise<RDeConsulta<RecetaDeSucursal | null>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.recetaDeSucursal.accion, async (tx, alcance) => {
        if (typeof entrada.productoId !== "string" || !esUuid(entrada.productoId)) return null;
        if (typeof entrada.sucursalId !== "string" || !esUuid(entrada.sucursalId)) return null;
        const sucursal = entrada.sucursalId.toLowerCase();
        if (!exigirSucursal(alcance, aSucursalId(sucursal)).ok) return null;
        const producto = await tx.productosParaStock.obtener(
          contexto.empresaId,
          entrada.productoId,
        );
        if (producto === null) return null;
        if (producto.claseDeUso !== "VENDIBLE" && producto.claseDeUso !== "ELABORADO") return null;
        const datos = {
          id: producto.id,
          nombre: producto.nombre,
          claseDeUso: producto.claseDeUso,
          activo: producto.activo,
        };
        const central = await tx.composicionesDeStock.ultimaVersion(
          contexto.empresaId,
          producto.id,
        );
        const propia = await tx.composicionesDeStock.ultimaPropia(
          contexto.empresaId,
          producto.id,
          sucursal,
        );
        const edita = (
          await exigirAccion(reglas, "composiciones.editar", () =>
            tx.autorizacion.delActor(contexto),
          )
        ).ok;
        const permisos = {
          puedeEditarLaCentral: edita && alcance === "TODAS",
          puedeEditarLaPropia: edita,
        };
        const ultimaCentral = central?.numero ?? 0;
        const rigePropia = propia !== null && propia.componentes.length > 0;
        const version = rigePropia ? propia : central;
        const base = {
          producto: datos,
          ...permisos,
          ultimaCentral,
          ultimaPropia: propia?.numero ?? 0,
        };
        if (version === null || version.componentes.length === 0) {
          return {
            ...base,
            rige: "CENTRAL",
            origenNumero: null,
            centralCambio: false,
            ficha: null,
          };
        }
        const ficha = await fichaDeLaVersion(
          tx,
          contexto,
          alcance,
          version,
          version,
          await veCostos(tx, contexto),
          sucursal,
        );
        return {
          ...base,
          rige: rigePropia ? "PROPIA" : "CENTRAL",
          origenNumero: rigePropia ? propia.origenNumero : null,
          centralCambio: rigePropia && (propia.origenNumero ?? 0) < ultimaCentral,
          ficha,
        };
      }),
  };
}
