import type { Conexiones } from "./conexiones";
import { leerConfiguracionDeRecepcion } from "./configuracion-de-recepcion";
import { entornoDelProceso, valoresDeLaPieza } from "./entorno";
import { envioDePedidosConfigurado } from "./envio-de-pedidos-configurado";

/** Si este entorno puede mandar pedidos de pago: el correo y la recepción, cada uno con su propia regla. Se pregunta en cada pedido (nada queda supuesto). */
export function envioDePedidosDisponible(
  conexiones: Pick<Conexiones, "configuracionDeCorreo">,
  entorno: () => Readonly<Record<string, string | undefined>> = entornoDelProceso,
): boolean {
  return envioDePedidosConfigurado([
    () => conexiones.configuracionDeCorreo(),
    () => leerConfiguracionDeRecepcion(valoresDeLaPieza(entorno(), "correo-recibido")),
  ]);
}
