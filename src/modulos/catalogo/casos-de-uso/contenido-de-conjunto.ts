import { exigirPerilla } from "../../../capacidades/planes/derechos";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  validarContenidoDeConjunto,
  validarLugarFijo,
  validarPlatoDeLista,
  type ComponenteDeConjunto,
  type ErrorDeContenido,
  type ErrorDeLugar,
  type PlatoDeLista,
} from "../dominio/conjuntos";
import {
  esUuid,
  opcionId,
  productoId,
  seccionDeCartaId,
  type SeccionDeCartaId,
} from "../dominio/identificadores";
import type { TxDeCatalogo } from "./contrato";

/**
 * El contenido de un combo tal como lo manda quien lo carga, leído y validado contra los productos y secciones de la empresa en la transacción del caso de uso
 * (`conjuntos.ts`), y lo que comparan la repetición y la auditoría. Vive aparte para que los casos de uso no pasen el tope de líneas.
 */
/** Un lugar como lo manda quien carga el combo (todo texto). La posición es el lugar en la lista (desde 1). */
type EntradaDePlato = Readonly<{
  productoId: string;
  varianteOpcionId?: string | null | undefined;
  opcionIds?: readonly string[] | undefined;
  /** Las medidas entre las que elige el cliente (0189); sin medidas, la fija `varianteOpcionId` o el plato no tiene. */
  medidas?: readonly string[] | undefined;
}>;

export type EntradaDeLugar =
  | Readonly<{
      tipo: "FIJO";
      cantidad: number;
      productoId: string;
      varianteOpcionId?: string | null | undefined;
    }>
  | Readonly<{
      tipo: "ELECCION_EN_SECCION";
      cantidad: number;
      seccionDeCartaId: string;
      platos?: readonly EntradaDePlato[] | undefined;
    }>
  | Readonly<{
      /** 0190: platos de cualquier sección de la carta, de 2 a 50; sin sección. */
      tipo: "ELECCION_EN_LISTA";
      cantidad: number;
      platos?: readonly EntradaDePlato[] | undefined;
    }>;

/** Los `id` del pedido, leídos: un texto que no es un uuid no puede ser el id de nada. */
function leerLugares(
  lugares: readonly EntradaDeLugar[],
): Resultado<readonly ComponenteDeConjunto[], "IDENTIFICADOR_INVALIDO"> {
  const ids: string[] = [];
  const componentes = lugares.map((l): ComponenteDeConjunto => {
    if (l.tipo === "FIJO") {
      const variante = l.varianteOpcionId ?? null;
      ids.push(l.productoId, ...(variante === null ? [] : [variante]));
      return {
        tipo: "FIJO",
        cantidad: l.cantidad,
        productoId: productoId(l.productoId),
        varianteOpcionId: variante === null ? null : opcionId(variante),
      };
    }
    const platos = (l.platos ?? []).map((p): PlatoDeLista => {
      const variante = p.varianteOpcionId ?? null;
      const opciones = p.opcionIds ?? [];
      const medidas = p.medidas ?? [];
      ids.push(p.productoId, ...(variante === null ? [] : [variante]), ...opciones, ...medidas);
      return {
        productoId: productoId(p.productoId),
        varianteOpcionId: variante === null ? null : opcionId(variante),
        opcionIds: opciones.map(opcionId),
        medidas: medidas.map(opcionId),
      };
    });
    if (l.tipo === "ELECCION_EN_LISTA")
      return { tipo: "ELECCION_EN_LISTA", cantidad: l.cantidad, platos };
    ids.push(l.seccionDeCartaId);
    return {
      tipo: "ELECCION_EN_SECCION",
      cantidad: l.cantidad,
      seccionDeCartaId: seccionDeCartaId(l.seccionDeCartaId),
      platos,
    };
  });
  return ids.every(esUuid) ? ok(componentes) : err("IDENTIFICADOR_INVALIDO");
}

/**
 * El contenido, validado: su forma (`validarContenidoDeConjunto`) y cada lugar contra los productos y secciones de la empresa leídos en ESTA transacción. Un producto,
 * una opción o una sección de otra empresa no se ven: salen como «no existe».
 */
export async function validarElContenido(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  lugares: readonly EntradaDeLugar[],
): Promise<
  Resultado<
    readonly ComponenteDeConjunto[],
    ErrorDeContenido | ErrorDeLugar | "IDENTIFICADOR_INVALIDO"
  >
> {
  const leidos = leerLugares(lugares);
  if (!leidos.ok) return leidos;
  const forma = validarContenidoDeConjunto(leidos.valor);
  if (!forma.ok) return forma;
  const componentes = forma.valor;
  const ids = componentes.flatMap((c) =>
    c.tipo === "FIJO" ? [c.productoId] : c.platos.map((p) => p.productoId),
  );
  const productos = await tx.conjuntos.productosParaElCombo(contexto.empresaId, ids);
  for (const [indice, c] of componentes.entries()) {
    const posicion = indice + 1;
    if (c.tipo === "FIJO") {
      const fijo = validarLugarFijo(
        posicion,
        c.varianteOpcionId,
        productos.get(c.productoId) ?? null,
      );
      if (!fijo.ok) return fijo;
      continue;
    }
    if (c.tipo === "ELECCION_EN_SECCION") {
      const seccion = await tx.productos.obtenerSeccion(contexto.empresaId, c.seccionDeCartaId);
      if (seccion === null || !seccion.activa) {
        return err({ codigo: "COMPONENTE_INVALIDO", posicion, causa: "SECCION_NO_EXISTE" });
      }
      // La sección entera: un servicio no se va a ofrecer; si son todos servicios, no quedaría nada para elegir y se dice.
      if (c.platos.length === 0 && (await soloTieneServicios(tx, contexto, c.seccionDeCartaId))) {
        return err({ codigo: "COMPONENTE_INVALIDO", posicion, causa: "SOLO_SERVICIOS" });
      }
    }
    for (const plato of c.platos) {
      const valido = validarPlatoDeLista(
        posicion,
        c.tipo === "ELECCION_EN_SECCION" ? c.seccionDeCartaId : null,
        plato,
        productos.get(plato.productoId) ?? null,
      );
      if (!valido.ok) return valido;
    }
  }
  return ok(componentes);
}

/** ¿Todos los productos activos de la sección son servicios? Con la página llena no se afirma (hay más sin mirar). */
async function soloTieneServicios(
  tx: TxDeCatalogo,
  contexto: ContextoOperativo,
  seccionId: SeccionDeCartaId,
): Promise<boolean> {
  const pagina = await tx.productos.listar(contexto.empresaId, {
    seccionId,
    activo: true,
    limite: PRODUCTOS_QUE_SE_MIRAN_DE_UNA_SECCION,
  });
  return (
    pagina.length > 0 &&
    pagina.length < PRODUCTOS_QUE_SE_MIRAN_DE_UNA_SECCION &&
    pagina.every((p) => p.producto.tipo === "SERVICIO")
  );
}

const PRODUCTOS_QUE_SE_MIRAN_DE_UNA_SECCION = 200;

/**
 * Dos contenidos son el mismo combo (para la repetición): mismo orden de lugares y platos; las opciones de un plato, en cualquier orden; las medidas que ofrece,
 * en su orden (es el orden en que las ve quien toma el pedido).
 */
export function mismoContenido(
  a: readonly ComponenteDeConjunto[],
  b: readonly ComponenteDeConjunto[],
): boolean {
  const canonico = (cs: readonly ComponenteDeConjunto[]) =>
    JSON.stringify(
      cs.map((c) =>
        c.tipo === "FIJO"
          ? [c.tipo, c.cantidad, c.productoId, c.varianteOpcionId]
          : [
              c.tipo,
              c.cantidad,
              c.tipo === "ELECCION_EN_SECCION" ? c.seccionDeCartaId : null,
              c.platos.map((p) => [
                p.productoId,
                p.varianteOpcionId,
                [...p.opcionIds].sort(),
                p.medidas,
              ]),
            ],
      ),
    );
  return canonico(a) === canonico(b);
}

/** La perilla `conjuntos` del plan, leída en esta transacción y sin caché: cargar y cambiar el contenido la exigen. */
export async function exigirLaPerilla(tx: TxDeCatalogo, contexto: ContextoOperativo) {
  const derechos = await tx.derechos.deLaEmpresa(contexto);
  return exigirPerilla(derechos, "conjuntos", { empresaId: contexto.empresaId });
}

/** Lo que queda en la auditoría de un contenido: los lugares tal como se guardaron. */
export const contenidoParaAuditar = (componentes: readonly ComponenteDeConjunto[]) =>
  componentes.map((c) =>
    c.tipo === "FIJO"
      ? {
          tipo: c.tipo,
          cantidad: c.cantidad,
          productoId: c.productoId,
          varianteOpcionId: c.varianteOpcionId,
        }
      : {
          tipo: c.tipo,
          cantidad: c.cantidad,
          ...(c.tipo === "ELECCION_EN_SECCION" ? { seccionDeCartaId: c.seccionDeCartaId } : {}),
          platos: c.platos.map((p) => ({
            productoId: p.productoId,
            varianteOpcionId: p.varianteOpcionId,
            opcionIds: [...p.opcionIds],
            medidas: [...p.medidas],
          })),
        },
  );
