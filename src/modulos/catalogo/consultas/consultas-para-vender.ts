import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { DependenciasDeConsultasDeCatalogo } from "../casos-de-uso/contrato";
import type { ErrorDeCatalogo } from "../casos-de-uso/errores";
import { paginaParaVender, type PaginaParaVender } from "../casos-de-uso/productos-para-vender";
import {
  promocionesParaVender,
  type LecturaDePromocionesParaVender,
} from "../casos-de-uso/promociones-para-vender";
import { FORMA_DE_UUID } from "../persistencia/filas";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDePromocionesParaVenderEnLaSucursal = Readonly<{ sucursalId: string }>;

export type EntradaDeProductosParaVender = Readonly<{
  sucursalId: string;
  despuesDe?: Readonly<{ nombreClave: string; id: string }> | undefined;
}>;

/** Tope de la lista de vendibles para elegir: una carta real queda muy por debajo. */
const MAXIMO_DE_VENDIBLES = 1000;

/**
 * Las consultas del mostrador sobre el catálogo (E4 §3, D-S2-5): LECTURA PURA (`read committed`), con `productos.ver` y la sucursal dentro del alcance de quien pide. No escriben nada.
 */
export function crearConsultasParaVender(d: DependenciasDeConsultasDeCatalogo) {
  return {
    /** Los productos activos que se venden, solo id y nombre (sin precio: el concepto de una tarifa puede no tenerlo), por nombre. */
    productosVendibles: (
      contexto: ContextoOperativo,
    ): Promise<R<readonly Readonly<{ id: string; nombre: string }>[]>> =>
      d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<R<readonly Readonly<{ id: string; nombre: string }>[]>> => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_CONSULTAS.productosVendibles.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const filas = await tx.productos.listar(contexto.empresaId, {
            claseDeUso: "VENDIBLE",
            activo: true,
            limite: MAXIMO_DE_VENDIBLES,
          });
          return ok(
            filas
              .filter((f) => f.producto.seVende)
              .map((f) => ({ id: f.producto.id, nombre: f.producto.nombre })),
          );
        },
      ),
    /**
     * Los productos que el mostrador ofrece en UNA sucursal, en páginas de `TAMANO_DE_PAGINA_PARA_VENDER` por `(nombre_clave, id)`, con su precio (el de la sucursal si lo tiene; si no, el de
     * la empresa: el mismo `precio_vigente` y la misma cuenta que `cotizarParaVender`), medidas, opciones y recargos. Solo entran los que `cotizarParaVender` aceptaría: activos, de clase
     * que se vende, con alícuota y completos; **los ocultos (por la empresa o por el local) no entran** (dueño, 12/11/2026: oculto = «ni en carta/pos»; «agotado» es «ocultar en este local»), ni los
     * de otra empresa. La sucursal es obligatoria: nunca se asume «todas»; una ajena al alcance, inexistente o cerrada falla cerrada. Dinero siempre como texto decimal.
     */
    productosParaVender: (
      contexto: ContextoOperativo,
      entrada: EntradaDeProductosParaVender,
    ): Promise<R<PaginaParaVender>> =>
      d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<R<PaginaParaVender>> => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_CONSULTAS.productosParaVender.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          if (!FORMA_DE_UUID.test(entrada.sucursalId)) return err("SUCURSAL_NO_ENCONTRADA");
          if (entrada.despuesDe !== undefined && !FORMA_DE_UUID.test(entrada.despuesDe.id))
            return err("IDENTIFICADOR_INVALIDO");
          const sucursal = sucursalId(entrada.sucursalId);
          const dentro = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            sucursal,
          );
          if (!dentro.ok) return dentro;
          const local = await tx.sucursales.obtener(contexto.empresaId, sucursal);
          if (local === null) return err("SUCURSAL_NO_ENCONTRADA");
          if (!local.activa) return err("SUCURSAL_INACTIVA");

          return ok(await paginaParaVender(tx, contexto, sucursal, entrada.despuesDe));
        },
      ),
    /**
     * Las promociones que hoy se pueden vender en UNA sucursal, con lo que quien vende tiene que elegir (DEC-CAT-073): las mismas reglas que el cobro de una promoción (`promocionesParaVender`). LECTURA PURA, con
     * `productos.ver` y la sucursal dentro del alcance de quien pide; una ajena, inexistente o cerrada falla cerrada (nunca «todas»).
     */
    promocionesParaVender: (
      contexto: ContextoOperativo,
      entrada: EntradaDePromocionesParaVenderEnLaSucursal,
    ): Promise<R<LecturaDePromocionesParaVender>> =>
      d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx): Promise<R<LecturaDePromocionesParaVender>> => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_CONSULTAS.promocionesParaVender.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          if (!FORMA_DE_UUID.test(entrada.sucursalId)) return err("SUCURSAL_NO_ENCONTRADA");
          const sucursal = sucursalId(entrada.sucursalId);
          const dentro = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            sucursal,
          );
          if (!dentro.ok) return dentro;
          const local = await tx.sucursales.obtener(contexto.empresaId, sucursal);
          if (local === null) return err("SUCURSAL_NO_ENCONTRADA");
          if (!local.activa) return err("SUCURSAL_INACTIVA");
          return ok(
            await promocionesParaVender(tx, {
              empresaId: contexto.empresaId,
              sucursalId: sucursal,
              ahora: contexto.ahora,
            }),
          );
        },
      ),
  };
}
