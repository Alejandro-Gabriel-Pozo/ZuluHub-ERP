import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeConfigurarDestinatario } from "./entradas-de-destinatario-de-pedidos";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Elegir a quién se piden los pagos» (Compras, pedido de pago a Administración; 0196): ver la dirección vigente y cambiarla. Verla pide `pedidos_de_pago.ver` y cambiarla `pedidos_de_pago.configurar`
 * (gerente y administrador, DEC-COM-198), las dos con alcance sobre TODAS las sucursales: el destinatario es de toda la empresa. Para los demás, el genérico.
 *  - **Leer no escribe.** Sin dirección configurada todavía, la pantalla muestra el campo vacío.
 *  - **Guardar** repetido (doble toque, reintento) no duplica: repetir la dirección vigente no escribe ni audita; una distinta agrega la versión siguiente (las anteriores no se editan ni se borran).
 *  - De la configuración solo sale la dirección; la empresa y quién actúa salen de la sesión.
 */

export type DependenciasDeDestinatarioDePedidosWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "configurarDestinatarioDePedidos">;
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "destinatarioDePedidos">;
  respuesta: DependenciasDeRespuesta;
}>;

export type DestinatarioParaLaPantalla = Readonly<{ direccion: string }>;

/** La dirección vigente, o la cadena vacía si todavía no se configuró. */
export function leerElDestinatarioDePedidos(
  d: DependenciasDeDestinatarioDePedidosWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<DestinatarioParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().destinatarioDePedidos(contexto),
    (vigente) => ({ direccion: vigente === null ? "" : vigente.direccion }),
  );
}

/** Fija la dirección; devuelve la vigente (también si ya era esa). */
export function configurarElDestinatarioDePedidos(
  d: DependenciasDeDestinatarioDePedidosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DestinatarioParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeConfigurarDestinatario,
    (entrada) => d.casosDeUso().configurarDestinatarioDePedidos(contexto, entrada),
    (hecho) => ({ direccion: hecho.direccion }),
  );
}
