import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { LARGO_MAXIMO_DEL_EMAIL_DE_CONTACTO } from "../primitivas/contacto/email";
import { LARGO_MAXIMO_DEL_TELEFONO } from "../primitivas/contacto/telefono";
import { TIPOS_DE_DOCUMENTO_DE_IDENTIDAD } from "../primitivas/identificacion-fiscal/documento";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeReservas } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";

/**
 * El aviso «Este huésped ya se alojó antes» de «Cargar reserva» (DEC-RES-045): de lo que el operador escribió, un sí o un no. Vive acá, y no en `apps/web`, para probarse con la base real sin
 * levantar Next (igual que `cargar-reserva-web.ts`). Es una LECTURA pura: no escribe, no audita y no guarda nada del pedido.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/huesped-recurrente-web.test.ts`):
 *  - **El permiso es de la consulta** (`estadias.crear`, el de la pantalla; DEC-RES-039). Con el módulo en desarrollo, sin el permiso o sin el módulo sale el motivo del guard, sin dato alguno.
 *  - **La empresa y la sucursal las pone el servidor**: del pedido no se lee ninguna; sin sucursal de trabajo, el genérico.
 *  - **Lista de permitidos**: solo se leen el tipo y el número del documento, el teléfono y el correo, con su largo máximo (el de su primitiva). Una señal sin sentido (documento mal formado,
 *    teléfono corto) no es un error: no cuenta.
 *  - **Nada de más sale**: solo `yaSeAlojo`; ni el nombre ni ningún dato de la estadía encontrada.
 */

const FORMA_DEL_PEDIDO = z.object({
  documentoTipo: z.enum(TIPOS_DE_DOCUMENTO_DE_IDENTIDAD).optional(),
  documentoNumero: texto.optional(),
  telefono: z.string().max(LARGO_MAXIMO_DEL_TELEFONO).optional(),
  email: z.string().max(LARGO_MAXIMO_DEL_EMAIL_DE_CONTACTO).optional(),
});

type PedidoDelAviso = z.output<typeof FORMA_DEL_PEDIDO>;

const leerElPedido = (crudo: unknown): Resultado<PedidoDelAviso, "PEDIDO_INVALIDO"> => {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? ok(forma.valor) : err("PEDIDO_INVALIDO");
};

/** ¿Alguna estadía de la empresa que ya se alojó coincide en documento, teléfono o correo con lo escrito? Sin sucursal de trabajo, el genérico. */
export function huespedYaSeAlojo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaSeAlojo: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedido,
    (p) => d.consultas().huespedYaSeAlojo(contexto, { ...p, sucursalId }),
    (s) => ({ yaSeAlojo: s.yaSeAlojo }),
  );
}
