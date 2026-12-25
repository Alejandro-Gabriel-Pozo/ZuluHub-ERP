import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeFichaDeFactura } from "./entradas-de-facturas";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * El historial de una factura para la pantalla (dueño, 17/12/2026: arriba de la factura, con quién y cuándo). Es una LECTURA: no escribe ni audita, y repetirla da lo mismo. Qué hechos ve cada rol los decide la consulta (`rastroDeLaFactura`:
 * el servidor, nunca la pantalla); acá solo se arma el pedido y se cambia el id de la persona por su correo (`personasParaMostrar`, una sola vez por factura, el mismo camino que la ficha de una compra: el dueño decidió el correo, sin nombre).
 * El id de persona NO sale nunca: si identidad no deja ver a las personas (permiso) o la persona no figura, el hecho sale sin «quién». Todo campo por campo (lista de permitidos); los instantes en ISO UTC. Los errores de negocio salen como el genérico.
 * Previene: mostrar un identificador donde va una persona, o un hecho de otra empresa. Chequeo: `src/composicion/rastro-de-factura-web.test.ts` (y `test/integracion/compras-rastro.test.ts`, de punta a punta).
 */

export type DependenciasDeRastroWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "rastroDeLaFactura">;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type RastroParaLaPantalla = Readonly<{
  hechos: readonly Readonly<{
    tipo:
      | "FACTURA_CARGADA"
      | "FACTURA_ANULADA"
      | "CORRECCION"
      | "PEDIDO_DE_PAGO"
      | "PEDIDO_ANULADO"
      | "CORREO_DEL_PEDIDO"
      | "PAGO_DECLARADO"
      | "PAGO_ANULADO"
      | "CONCILIACION"
      | "CONCILIACION_ANULADA";
    /** ISO 8601 (UTC). */
    cuando: string;
    /** El correo de quien lo hizo; `null` si el hecho no lo trae para esta vista o no se puede mostrar. Nunca un identificador. */
    persona: string | null;
    numeroDelPedido: number | null;
    /** El pedido que se puede anular (su correo no salió); `null` en el resto y en la vista del empleado. */
    pedidoParaAnular: string | null;
    /** `AAAA-MM-DD`. */
    fechaDePago: string | null;
  }>[];
}>;

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

/** El historial de una factura de la empresa; una que no existe, es de otra empresa o fuera del alcance es indistinguible (el genérico). */
export function rastroDeLaFacturaParaLaPantalla(
  d: DependenciasDeRastroWeb,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<RastroParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { comprobanteId },
    entradaDeFichaDeFactura,
    async (entrada) => {
      const rastro = await d.consultas().rastroDeLaFactura(contexto, entrada);
      if (!rastro.ok) return rastro;
      const ids = [
        ...new Set(
          rastro.valor.hechos.flatMap((h) => (h.persona === undefined ? [] : [h.persona])),
        ),
      ];
      const personas =
        ids.length === 0
          ? ok(new Map<string, string>())
          : await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids });
      // Sin permiso para ver personas, el historial sale sin «quién»; cualquier otro fallo (base, entrada) no se esconde.
      if (
        !personas.ok &&
        !(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))
      )
        return err(personas.error);
      const correos = personas.ok ? personas.valor : new Map<string, string>();
      return ok({
        hechos: rastro.valor.hechos,
        correoDe: (id: string) => correos.get(personaId(id)) ?? null,
      });
    },
    ({ hechos, correoDe }) => ({
      hechos: hechos.map((h) => ({
        tipo: h.tipo,
        cuando: h.cuando,
        persona: h.persona === undefined ? null : correoDe(h.persona),
        numeroDelPedido: h.numeroDelPedido ?? null,
        pedidoParaAnular: h.pedidoParaAnular ?? null,
        fechaDePago: h.fechaDePago ?? null,
      })),
    }),
  );
}
