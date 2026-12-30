import {
  CODIGO_DE_CLIENTE,
  PROYECTOS_DE_VERCEL_DE_CLIENTES,
  leerPedidoDeVercel,
} from "./plan-de-variables";

/** El dominio de Pedernal del que cuelgan las consolas de plataforma de los clientes (nunca el dominio del cliente: HDN-1 §3). */
export const DOMINIO_DE_LAS_CONSOLAS = "pedernal.com.ar";

/**
 * Los clientes con base propia que tienen su CONSOLA de plataforma dedicada (dueño, 14/12/2026, «Si»: consola del hotel de solo lectura, HDN-1 opción A; DEC-CI-004). Lista CERRADA.
 * El proyecto de Vercel y el host NO se escriben: salen del código del cliente (`pedernal-plataforma-<codigo>` y `consola-<codigo>.pedernal.com.ar`), así que ninguna consola puede
 * apuntar al proyecto de otro cliente, a la consola de preview (`pedernal-plataforma`) ni a un dominio del cliente. El id del proyecto lo da Vercel cuando el dueño lo crea y se
 * confirma contra su API en cada corrida (por nombre y equipo). Previene: cargar variables o desplegar la consola en el proyecto equivocado por un texto libre.
 */
export const CLIENTES_CON_CONSOLA: readonly string[] = ["cliente-hdn"];

export type ConsolaDeCliente = Readonly<{
  /** `cliente-<codigo>`: el mismo ambiente de `migrar.yml` y del Environment de GitHub. */
  ambiente: string;
  /** El NOMBRE del proyecto de Vercel de la consola (no su id). */
  nombreDelProyecto: string;
  /** El host donde atiende la consola, sin esquema. */
  host: string;
}>;

/** La consola de un cliente de la lista cerrada, o `null` (falla cerrado) si el texto no es un cliente con base propia que tenga consola. */
export function leerConsolaDeCliente(
  texto: string | undefined,
  conConsola: readonly string[] = CLIENTES_CON_CONSOLA,
  clientes: Readonly<Record<string, string>> = PROYECTOS_DE_VERCEL_DE_CLIENTES,
): ConsolaDeCliente | null {
  const pedido = leerPedidoDeVercel(texto, clientes);
  if (pedido === null || !CODIGO_DE_CLIENTE.test(pedido.texto)) return null;
  if (!conConsola.includes(pedido.texto)) return null;
  const codigo = pedido.texto.slice("cliente-".length);
  return {
    ambiente: pedido.texto,
    nombreDelProyecto: `pedernal-plataforma-${codigo}`,
    host: `consola-${codigo}.${DOMINIO_DE_LAS_CONSOLAS}`,
  };
}
