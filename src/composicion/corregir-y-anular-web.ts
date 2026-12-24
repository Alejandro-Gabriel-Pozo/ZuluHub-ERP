import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  entradaDeAnularComprobante,
  entradaDeCorregirComprobante,
} from "./entradas-de-venta-sin-emision";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { DependenciasDeVentaSinEmisionWeb } from "./venta-sin-emision-web";

/**
 * ANULAR y CORREGIR un comprobante cargado, desde la web (CVC-3d-1). Son la frontera de `anularComprobante` y `corregirComprobante`: lo que manda el formulario se valida con lista de permitidos (ninguna clave de más,
 * ni empresa ni quién actúa ni estado) y TODO lo demás lo decide el servidor dentro de su transacción: el permiso (`ventas_cargadas.anular` y `.corregir`: gerente y administrador; el operador no), el alcance de la
 * sucursal del comprobante (y la del punto nuevo, al corregir), el control de versión (`versionEsperada`: otra persona lo tocó ⇒ el aviso de Fiscal «Los datos cambiaron mientras los mirabas…»), el motivo obligatorio,
 * la factura con notas vigentes (`FACTURA_CON_NOTAS_VIGENTES`: no se anula ni se corrige) y, al corregir, las mismas reglas que una carga.
 * Idempotencia: anular uno ya anulado es éxito (`yaEstaba`, sin escribir ni auditar), aunque la versión sea vieja; corregir lleva la clave del comprobante nuevo, que fija la pantalla al abrirse: el mismo pedido otra vez
 * devuelve lo ya corregido (`yaExistia`) y la misma clave con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia y atomicidad: el comprobante se toma bloqueado; el anterior anulado y el nuevo quedan los dos o ninguno.
 * Previene: anular o corregir con una versión que ya cambió, un operador que anula, un doble clic que duplica la corrección y un comprobante de otra empresa o sucursal. Chequeo: `test/integracion/corregir-y-anular-web.test.ts`.
 */

export type ComprobanteAnuladoParaLaPantalla = Readonly<{ id: string; yaEstaba: boolean }>;
export type ComprobanteCorregidoParaLaPantalla = Readonly<{ id: string; yaExistia: boolean }>;

export function anularUnComprobante(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ComprobanteAnuladoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeAnularComprobante,
    (entrada) => d.casosDeUso().anularComprobante(contexto, entrada),
    (salida) => ({ id: salida.comprobante.id, yaEstaba: salida.yaEstaba }),
  );
}

export function corregirUnComprobante(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ComprobanteCorregidoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCorregirComprobante,
    async (entrada) => {
      // Un cliente DISTINTO del que tenía se comprueba como en la carga; el que ya tenía se conserva aunque después se le haya suspendido la cuenta.
      const clienteId = entrada.corregido.clienteId ?? null;
      if (clienteId !== null) {
        const anterior = await d
          .consultas()
          .detalleDelComprobanteCargado(contexto, entrada.comprobanteId);
        if (!anterior.ok) return anterior;
        if (anterior.valor.clienteId !== clienteId) {
          const cliente = await d.consultas().clienteParaCargar(contexto, { clienteId });
          if (!cliente.ok) return cliente;
        }
      }
      return d.casosDeUso().corregirComprobante(contexto, entrada);
    },
    (salida) => ({ id: salida.comprobante.id, yaExistia: salida.yaExistia }),
  );
}
