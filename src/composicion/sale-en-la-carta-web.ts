import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { SaleEnLaCartaDeUnaPromocion } from "../modulos/catalogo/publico";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDeSaleEnLaCarta } from "./entradas-de-sale-en-la-carta";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * «Sale en la carta» de una promoción (E8-T10, PR-E3; dueño, 19/12/2026), desde la pantalla de editar. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/conjunto-en-la-carta.test.ts`):
 *  - **Los permisos son del caso de uso.** `cambiarSaleEnLaCarta` exige `productos.editar` y `productos.cambiar_precio`, el local dentro del alcance y, para prender, la perilla `conjuntos`.
 *  - **El local lo pone el servidor.** Llega ya resuelto (el elegido en este dispositivo): del navegador solo se lee la promoción, el estado y la sección.
 *  - **Repetir no duplica ni deshace.** Es un ESTADO: el mismo pedido otra vez es `yaEstaba`, sin escribir ni auditar.
 *  - **Un error de negocio es el genérico** («Esta acción no está permitida», dueño, 30/10/2026: interfaz sobria); uno inesperado sale sin detalle y con referencia (ADR-016).
 */

export type DependenciasDeSaleEnLaCartaWeb = Readonly<{
  casosDeUsoDeCatalogo: () => Pick<ReturnType<Web["casosDeUsoDeCatalogo"]>, "cambiarSaleEnLaCarta">;
  consultasDeCatalogo: () => Pick<
    ReturnType<Web["consultasDeCatalogo"]>,
    "saleEnLaCartaDeLasPromociones"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO: ErrorPublico = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Lo que devuelve el cambio: la promoción y si ya estaba así (no se escribió nada). */
export type ResultadoDeSaleEnLaCarta = Readonly<{ promocionId: string; yaEstaba: boolean }>;

/** Prende o apaga que la promoción salga en la carta del local pedido. `crudo`: `{ promocionId, sale, seccionId }`. */
export async function cambiarElSaleEnLaCarta(
  d: DependenciasDeSaleEnLaCartaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeSaleEnLaCarta>> {
  const pedido = leerElPedidoDeSaleEnLaCarta(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  try {
    const hecho = await d.casosDeUsoDeCatalogo().cambiarSaleEnLaCarta(contexto, {
      productoId: pedido.valor.promocionId,
      sucursalId,
      sale: pedido.valor.sale,
      seccionId: pedido.valor.seccionId,
    });
    if (!hecho.ok) {
      return { ok: false, error: errorAPublico(traducirErrorDeCatalogo(hecho.error), d.respuesta) };
    }
    return {
      ok: true,
      dato: { promocionId: pedido.valor.promocionId, yaEstaba: hecho.valor.yaEstaba },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** «Sale en la carta» de las promociones de un local (`productos.ver`). Es una LECTURA. */
export async function verElSaleEnLaCarta(
  d: DependenciasDeSaleEnLaCartaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<readonly SaleEnLaCartaDeUnaPromocion[]>> {
  try {
    const leida = await d
      .consultasDeCatalogo()
      .saleEnLaCartaDeLasPromociones(contexto, { sucursalId });
    if (!leida.ok) {
      return { ok: false, error: errorAPublico(traducirErrorDeCatalogo(leida.error), d.respuesta) };
    }
    return { ok: true, dato: leida.valor };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
