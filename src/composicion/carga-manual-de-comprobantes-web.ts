import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err } from "../primitivas/resultado/resultado";
import { entradaDeCargarComprobante } from "./entradas-de-venta-sin-emision";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { DependenciasDeVentaSinEmisionWeb } from "./venta-sin-emision-web";

/**
 * La carga MANUAL de un comprobante de venta hecho afuera, desde la web (CVC-3c). Es la frontera de `cargarComprobante`: lo que manda el formulario se valida con lista de permitidos (`entradaDeCargarComprobante`: ninguna clave de más, ni
 * empresa ni quién carga ni estado) y lo demás lo decide el servidor dentro de su transacción: permiso `ventas_cargadas.cargar` (el operador no carga), alcance de la sucursal del punto, el cierre EXACTO del total contra las líneas (el servidor
 * recalcula el IVA; no confía en lo que mande la pantalla), la alícuota de cada concepto, la letra permitida por la condición del emisor a la fecha y el número que no se repite.
 * La SUCURSAL ACTIVA es del pedido y la verifica el servidor: el punto tiene que ser de la sucursal en la que trabaja la persona; uno de otra sucursal, aunque esté en su alcance, se rechaza igual que uno inexistente (sin pistas).
 * Idempotencia: la clave la fija el formulario al abrirse; el doble clic o el reintento con la MISMA clave y el mismo contenido devuelven lo ya cargado (`yaExistia`, que no es un error); la misma clave con otro contenido, `CLAVE_REUTILIZADA`.
 * Concurrencia y atomicidad: las resuelve el caso de uso (una transacción con cabecera, líneas, importes y auditoría; dos cargas del mismo número a la vez dejan UNA).
 * Previene: cargar en una sucursal que no es la activa, un total que el navegador «arregla», un doble clic que duplica y un operador que escribe. Chequeo: `test/integracion/carga-manual-de-comprobantes-web.test.ts` y `entradas-de-venta-sin-emision.test.ts`.
 */

export type ComprobanteCargadoParaLaPantalla = Readonly<{ id: string; yaExistia: boolean }>;

export function cargarUnComprobante(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ComprobanteCargadoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCargarComprobante,
    async (entrada) => {
      const { sucursalElegida, ...pedido } = entrada;
      const puntos = await d.consultas().listarPuntosDeVentaExternos(contexto, {});
      if (!puntos.ok) return puntos;
      const punto = puntos.valor.find((p) => p.punto.id === entrada.puntoId);
      if (punto === undefined || punto.punto.sucursalId !== sucursalElegida) {
        return err("PUNTO_NO_ENCONTRADO");
      }
      // El cliente solo se elige con «Pendiente de cobro», y el servidor comprueba que sea de la empresa y tenga la cuenta habilitada (no se confía en la lista de la pantalla).
      const clienteId = pedido.clienteId ?? null;
      if (clienteId !== null) {
        if (pedido.cobro.tipo !== "A_CUENTA") return err("COBRO_INVALIDO");
        const cliente = await d.consultas().clienteParaCargar(contexto, { clienteId });
        if (!cliente.ok) return cliente;
      }
      return d.casosDeUso().cargarComprobante(contexto, pedido);
    },
    (salida) => ({ id: salida.comprobante.id, yaExistia: salida.yaExistia }),
  );
}
