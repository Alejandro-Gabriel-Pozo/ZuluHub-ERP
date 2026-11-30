import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ExistenciasValorizadas } from "../modulos/stock/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  codificar,
  decodificar,
  depositosYElegido,
  entradaDeLectura,
  formaDelCursorDeExistencias,
  type DepositoParaElSelector,
  type EntradaDeLectura,
} from "./existencias-y-libro-web";
import { accionDeStock } from "./errores-de-stock";
import type { Web } from "./web";

/**
 * La pestaña «Valorizado» de stock (lectura; el stock valorizado «hoy», decisión del dueño del 16/11/2026, fila 194, punto 5A): el valor del depósito elegido de la sucursal elegida y el detalle
 * por artículo (existencia × costo = valor). No escribe ni audita y repetirla da lo mismo.
 *  - **Solo con `costos.ver`** (gerente y administrador): lo decide la consulta en el servidor; sin el permiso sale el genérico, igual que cualquier otro rechazo.
 *  - **La sucursal la pone el servidor** (nunca el pedido); el depósito se elige entre los de esa sucursal y nunca es «todos»: uno ajeno o inexistente sale como el genérico, indistinguible.
 *  - **Dinero como texto decimal** en `ARS` (ADR-006): lo que no tiene costo sale con `valor` en `null` y sus unidades aparte, nunca como cero ni dentro del total.
 *  - **Paginación por cursor opaco** (`despues`): uno roto sale como el genérico. El total es el de todo el depósito, no el de la página.
 */

export type DependenciasDeValorizadoWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeStock"]>,
    "existenciasValorizadas" | "listarDepositos"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type FilaDelValorizado = Readonly<{
  articuloId: string;
  nombre: string;
  unidadId: string;
  existencia: string;
  /** `null` si el par nunca tuvo costo. */
  costoUnitario: string | null;
  /** `null` si el par nunca tuvo costo: nunca cero. */
  valor: string | null;
  /** Texto decimal; «0.0000» si todo lo que hay tiene costo. */
  cantidadSinCosto: string;
}>;

export type ValorizadoParaLaPantalla = Readonly<{
  depositos: readonly DepositoParaElSelector[];
  depositoId: string | null;
  moneda: "ARS";
  valorTotal: string;
  paresConUnidadesSinCosto: number;
  filas: readonly FilaDelValorizado[];
  /** Pasar como `despues` para pedir la página siguiente; `null` si no hay más. */
  siguiente: string | null;
}>;

const SIN_VALORIZADO: ExistenciasValorizadas = {
  moneda: "ARS",
  valorTotal: "0.00",
  paresConUnidadesSinCosto: 0,
  filas: [],
  siguiente: null,
};

/** El stock valorizado del depósito elegido (el pedido si es de la sucursal; si no el primero), de a una página. */
export function valorizadoDelDeposito(
  d: DependenciasDeValorizadoWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ValorizadoParaLaPantalla>> {
  return accionDeStock<
    EntradaDeLectura,
    Readonly<{
      depositos: readonly DepositoParaElSelector[];
      depositoId: string | null;
      pagina: ExistenciasValorizadas;
    }>,
    ValorizadoParaLaPantalla
  >(
    d.respuesta,
    crudo,
    entradaDeLectura,
    async (entrada) => {
      const cursor = decodificar(entrada.despues, formaDelCursorDeExistencias);
      if (cursor === "ROTO") return err("IDENTIFICADOR_INVALIDO");
      const elegido = await depositosYElegido(d, contexto, sucursalId, entrada.depositoId);
      if (!elegido.ok) return elegido;
      const { depositos, depositoId } = elegido.valor;
      if (depositoId === null) return ok({ depositos, depositoId, pagina: SIN_VALORIZADO });
      const pagina = await d
        .consultas()
        .existenciasValorizadas(contexto, { depositoId, despuesDe: cursor });
      return pagina.ok ? ok({ depositos, depositoId, pagina: pagina.valor }) : pagina;
    },
    ({ depositos, depositoId, pagina }): ValorizadoParaLaPantalla => ({
      depositos,
      depositoId,
      moneda: pagina.moneda,
      valorTotal: pagina.valorTotal,
      paresConUnidadesSinCosto: pagina.paresConUnidadesSinCosto,
      filas: pagina.filas.map((f) => ({
        articuloId: f.articuloId,
        nombre: f.nombre,
        unidadId: f.unidadId,
        existencia: f.existencia,
        costoUnitario: f.costoUnitario,
        valor: f.valor,
        cantidadSinCosto: f.cantidadSinCosto,
      })),
      siguiente: pagina.siguiente === null ? null : codificar(pagina.siguiente),
    }),
  );
}
