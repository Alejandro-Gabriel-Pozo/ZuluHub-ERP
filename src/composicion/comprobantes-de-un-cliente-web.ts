import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  EntradaDeListarComprobantesDeUnCliente,
  PaginaDeComprobantesDeUnCliente,
} from "../modulos/fiscal/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { accionDeWeb } from "./accion-de-web";
import { entero, identificador, texto } from "./entradas-de-facturacion";
import { leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import type { DependenciasDeFacturacionWeb } from "./facturacion-web";

/**
 * Los comprobantes de UN cliente en todas las sucursales que la persona ve (`comprobantes.ver`). Vive aparte de `facturacion-web.ts` y de `entradas-de-facturacion.ts` (los dos en el tope de tamaño) y sigue sus mismas
 * reglas: el `contexto` lo resuelve el servidor; la consulta exige SU acción al guard dentro de su transacción (acá no se decide ningún permiso); todo sale por `aRespuestaFiscal`; y el pedido trae solo el cliente, el
 * límite y la clave de la página: NINGUNA sucursal viaja, las resuelve el servidor desde el alcance de la persona (sin ninguna, `SUCURSAL_FUERA_DE_ALCANCE`; nunca «todas»). Lista blanca: cada fila sale con su sucursal
 * (id y nombre) y nada más.
 */

const formaDeListarDeUnCliente = z.object({
  clienteId: identificador,
  limite: entero.optional(),
  despuesDe: texto.optional(),
});

export function entradaDeListarDeUnCliente(
  crudo: unknown,
): Resultado<EntradaDeListarComprobantesDeUnCliente, ErrorDeEntrada> {
  const forma = leer(formaDeListarDeUnCliente, crudo);
  if (!forma.ok) return forma;
  const l = forma.valor;
  // Solo se pasan las claves con valor: las opcionales del pedido no admiten `undefined` explícito.
  return ok({
    clienteId: l.clienteId,
    ...(l.limite === undefined ? {} : { limite: l.limite }),
    ...(l.despuesDe === undefined ? {} : { despuesDe: l.despuesDe }),
  });
}

export function listarComprobantesDeUnCliente(
  d: DependenciasDeFacturacionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PaginaDeComprobantesDeUnCliente>> {
  return accionDeWeb(
    d.respuesta,
    crudo,
    entradaDeListarDeUnCliente,
    (pedido) => d.consultas().listarComprobantesDeUnCliente(contexto, pedido),
    (pagina) => ({ items: pagina.items, siguiente: pagina.siguiente }),
  );
}
