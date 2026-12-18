import { sql, type Kysely } from "kysely";

/** La tabla que la puerta pública mira (0206: cuatro columnas y la política por el token). */
export type PublicoDePedidoDb = {
  pedido_de_pago: {
    id: string;
    empresa_id: string;
    token_de_respuesta: string | null;
    anula_a: string | null;
  };
};

/**
 * Buscar el pedido de pago por el token de su dirección de respuesta, SIN contexto de empresa (tramo 4, C3; 0206): SOLO LECTURA con el rol `pedernal_publico`, dentro de UNA transacción de lectura (`TransaccionesPublicas.leer`). El token entra SIEMPRE
 * por parámetro (`set_config(…, true)` vale hasta el final de la transacción y el `where` lo repite): nunca se concatena en el SQL. Lo que se ve lo deciden el `GRANT` por columna y la política de 0206: sin el valor o con otro, la base no devuelve filas, y el
 * pedido espejo (`anula_a`) no se ve. Un token que no tiene la forma de un token (32 hex en minúsculas) responde `null` SIN tocar la base. Devuelve solo la empresa y el pedido: nada más sale de acá. Un fallo de la base NO es `null`: se lanza.
 */
export interface LecturaPublicaDePedidos {
  porToken(token: string): Promise<Readonly<{ empresaId: string; pedidoId: string }> | null>;
}

const FORMA_DEL_TOKEN = /^[0-9a-f]{32}$/; // fuente-unica: ajeno — 128 bits en hexadecimal: la forma del token de respuesta de 0196

export function crearLecturaPublicaDePedidos(db: {
  withTables<T extends object>(): Kysely<T & PublicoDePedidoDb>;
}): LecturaPublicaDePedidos {
  const k = db.withTables<object>();
  return {
    async porToken(token) {
      if (!FORMA_DEL_TOKEN.test(token)) return null;
      await sql`select set_config('app.token_de_pedido', ${token}, true)`.execute(k);
      const fila = await k
        .selectFrom("pedido_de_pago")
        .select(["id", "empresa_id"])
        .where("token_de_respuesta", "=", token)
        .where("anula_a", "is", null)
        .executeTakeFirst();
      return fila === undefined ? null : { empresaId: fila.empresa_id, pedidoId: fila.id };
    },
  };
}
