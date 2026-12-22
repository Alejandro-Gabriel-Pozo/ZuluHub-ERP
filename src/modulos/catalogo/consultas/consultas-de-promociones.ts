import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { TxDeConsultasDeCatalogo } from "../casos-de-uso/contrato";
import type { DependenciasDeConsultasDeCatalogo } from "../casos-de-uso/contrato";
import type { ErrorDeCatalogo } from "../casos-de-uso/errores";
import { FORMA_DE_UUID } from "../persistencia/filas";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/** Lo que se sabe de «Sale en la carta» (0212) de una promoción en un local: si sale y en qué sección. Una promoción que nunca se prendió no figura. */
export type SaleEnLaCartaDeUnaPromocion = Readonly<{
  productoId: string;
  sale: boolean;
  seccionId: string;
}>;

type R<S> = Resultado<S, ErrorDeCatalogo | MotivoDeRechazo | ErrorDePersistencia>;

const PAGINA_POR_OMISION = 50;
const PAGINA_MAXIMA = 100;

/** Una promoción (un combo) en la lista: su nombre, si está activa, su precio vigente de la empresa (texto decimal; `null` si no tiene) y cuántos lugares lleva. */
export type PromocionDeLaLista = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  precio: string | null;
  lugares: number;
}>;

export type PaginaDePromociones = Readonly<{
  promociones: readonly PromocionDeLaLista[];
  /** Pasar como `despuesDe` para pedir la página siguiente; `null` si no hay más. */
  siguiente: Readonly<{ nombreClave: string; id: string }> | null;
}>;

export type EntradaDeListarPromociones = Readonly<{
  texto?: string | undefined;
  despuesDe?: Readonly<{ nombreClave: string; id: string }> | undefined;
  limite?: number | undefined;
}>;

/** Un plato de un lugar «a elegir», como lo ve quien edita: el producto, la medida fijada, las medidas a elegir y las opciones ya decididas. */
export type PlatoDeLaPromocion = Readonly<{
  productoId: string;
  varianteOpcionId: string | null;
  medidas: readonly string[];
  opcionIds: readonly string[];
}>;

/** Un lugar de la promoción: uno fijo, uno a elegir de una sección (con su lista, vacía = toda la sección) o uno a elegir de una lista de platos de varias secciones. */
export type LugarDeLaPromocion =
  | Readonly<{
      tipo: "FIJO";
      cantidad: number;
      productoId: string;
      varianteOpcionId: string | null;
    }>
  | Readonly<{
      tipo: "ELECCION_EN_SECCION";
      cantidad: number;
      seccionDeCartaId: string;
      platos: readonly PlatoDeLaPromocion[];
    }>
  | Readonly<{
      tipo: "ELECCION_EN_LISTA";
      cantidad: number;
      platos: readonly PlatoDeLaPromocion[];
    }>;

/** La promoción con su versión vigente: lo que precarga «Editar» y el número que se manda como `versionEsperada` al guardar. */
export type PromocionParaVer = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  precio: string | null;
  /** La fila de precio de la empresa que se vio: se manda como `precioIdEsperado` al guardar (`null` si no tiene). */
  precioId: string | null;
  versionId: string;
  version: number;
  lugares: readonly LugarDeLaPromocion[];
}>;

const aPlatos = (
  platos: readonly Readonly<{
    productoId: string;
    varianteOpcionId: string | null;
    medidas: readonly string[];
    opcionIds: readonly string[];
  }>[],
): readonly PlatoDeLaPromocion[] =>
  platos.map((p) => ({
    productoId: p.productoId,
    varianteOpcionId: p.varianteOpcionId,
    medidas: [...p.medidas],
    opcionIds: [...p.opcionIds],
  }));

/**
 * Las consultas de las promociones (E8-T10, PR-A; DEC-CAT-063), de solo lectura: cada una pide `productos.ver` (los tres roles; quien opera ve las promociones y no las cambia).
 * Todo filtra por la empresa del contexto: una promoción de otra empresa responde igual que una que no existe. Nada de más sale: lista blanca campo por campo.
 */
export function crearConsultasDePromociones(d: DependenciasDeConsultasDeCatalogo) {
  const leer = <S>(
    contexto: ContextoOperativo,
    accion: "productos.ver",
    trabajo: (tx: TxDeConsultasDeCatalogo) => Promise<R<S>>,
  ): Promise<R<S>> =>
    d.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<R<S>> => {
        const permiso = await exigirAccion(d.reglas, accion, () =>
          tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        return trabajo(tx);
      },
    );

  return {
    /** Las promociones de la empresa (activas o no), por nombre, de a una página. Con `despuesDe` (el `siguiente` de la página anterior) sigue donde quedó. */
    listarPromociones: (
      contexto: ContextoOperativo,
      entrada: EntradaDeListarPromociones = {},
    ): Promise<R<PaginaDePromociones>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.listarPromociones.accion, async (tx) => {
        const { despuesDe } = entrada;
        if (despuesDe !== undefined && !FORMA_DE_UUID.test(despuesDe.id)) {
          return err("IDENTIFICADOR_INVALIDO");
        }
        const pedido = entrada.limite ?? PAGINA_POR_OMISION;
        if (!Number.isInteger(pedido) || pedido < 1) return err("IDENTIFICADOR_INVALIDO");
        const limite = Math.min(pedido, PAGINA_MAXIMA);
        const { empresaId } = contexto;
        const filas = await tx.conjuntos.listar(empresaId, {
          texto: entrada.texto,
          despuesDe,
          limite: limite + 1,
        });
        const pagina = filas.slice(0, limite);
        const lugares = await tx.conjuntos.cantidadDeLugares(
          empresaId,
          pagina.map((f) => f.id),
        );
        const promociones: PromocionDeLaLista[] = [];
        for (const fila of pagina) {
          const vigente = await tx.precios.vigente(empresaId, fila.id, null, null, contexto.ahora);
          promociones.push({
            id: fila.id,
            nombre: fila.nombre,
            activa: fila.activo,
            precio: vigente === null ? null : vigente.precio,
            lugares: lugares.get(fila.id) ?? 0,
          });
        }
        const ultima = pagina[pagina.length - 1];
        return ok({
          promociones,
          siguiente:
            filas.length > limite && ultima !== undefined
              ? { nombreClave: ultima.nombreClave, id: ultima.id }
              : null,
        });
      }),

    /** Una promoción con su versión vigente (lugares, platos, medidas y opciones) y el número de esa versión. Una de otra empresa, o que no es un combo, es `PRODUCTO_NO_ENCONTRADO`. */
    verPromocion: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ productoId: string }>,
    ): Promise<R<PromocionParaVer>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.verPromocion.accion, async (tx) => {
        if (!FORMA_DE_UUID.test(entrada.productoId)) return err("PRODUCTO_NO_ENCONTRADO");
        const { empresaId } = contexto;
        const combo = await tx.conjuntos.obtener(empresaId, entrada.productoId);
        if (combo === null) return err("PRODUCTO_NO_ENCONTRADO");
        const version = await tx.conjuntos.ultimaVersion(empresaId, combo.id);
        if (version === null) return err("PRODUCTO_NO_ENCONTRADO");
        const ultima = await tx.precios.ultimaDelAlcance(empresaId, combo.id, null, null);
        return ok({
          id: combo.id,
          nombre: combo.nombre,
          activa: combo.activo,
          precio: ultima === null ? null : ultima.precio,
          precioId: ultima === null ? null : ultima.id,
          versionId: version.id,
          version: version.numero,
          lugares: version.componentes.map((c): LugarDeLaPromocion => {
            if (c.tipo === "FIJO") {
              return {
                tipo: "FIJO",
                cantidad: c.cantidad,
                productoId: c.productoId,
                varianteOpcionId: c.varianteOpcionId,
              };
            }
            if (c.tipo === "ELECCION_EN_SECCION") {
              return {
                tipo: "ELECCION_EN_SECCION",
                cantidad: c.cantidad,
                seccionDeCartaId: c.seccionDeCartaId,
                platos: aPlatos(c.platos),
              };
            }
            return { tipo: "ELECCION_EN_LISTA", cantidad: c.cantidad, platos: aPlatos(c.platos) };
          }),
        });
      }),

    /**
     * «Sale en la carta» de las promociones de UN local (0212): las que alguna vez se prendieron o apagaron en él. Es la lectura de la pantalla de editar; `productos.ver` y el local dentro
     * del alcance de quien pide (una ajena, inexistente o cerrada falla cerrada: nunca «todas»). Lectura pura: no escribe ni audita.
     */
    saleEnLaCartaDeLasPromociones: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string }>,
    ): Promise<R<readonly SaleEnLaCartaDeUnaPromocion[]>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.saleEnLaCartaDeLasPromociones.accion,
        async (tx) => {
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
          const filas = await tx.conjuntosEnLaCarta.delLocal(contexto.empresaId, sucursal);
          return ok(
            filas.map((f) => ({ productoId: f.productoId, sale: f.sale, seccionId: f.seccionId })),
          );
        },
      ),
  };
}
