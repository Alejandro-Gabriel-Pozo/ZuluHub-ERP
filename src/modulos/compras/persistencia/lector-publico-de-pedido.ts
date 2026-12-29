import { sql, type Kysely } from "kysely";

/** La tabla que la puerta pública mira (0206: cuatro columnas y la política por el token). */
export type PublicoDePedidoDb = {
  pedido_de_pago: {
    id: string;
    empresa_id: string;
    token_de_respuesta: string | null;
    anula_a: string | null;
  };
  /** 0281: la puerta del aviso de rebote (otras cuatro columnas y la política por el identificador del envío). */
  envio_de_pedido: {
    empresa_id: string;
    pedido_id: string;
    numero_de_envio: number;
    id_del_proveedor: string | null;
  };
};

/**
 * Buscar el pedido de pago por el token de su dirección de respuesta, SIN contexto de empresa (tramo 4, C3; 0206): SOLO LECTURA con el rol `pedernal_publico`, dentro de UNA transacción de lectura (`TransaccionesPublicas.leer`). El token entra SIEMPRE
 * por parámetro (`set_config(…, true)` vale hasta el final de la transacción y el `where` lo repite): nunca se concatena en el SQL. Lo que se ve lo deciden el `GRANT` por columna y la política de 0206: sin el valor o con otro, la base no devuelve filas, y el
 * pedido espejo (`anula_a`) no se ve. Un token que no tiene la forma de un token (32 hex en minúsculas) responde `null` SIN tocar la base. Devuelve solo la empresa y el pedido: nada más sale de acá. Un fallo de la base NO es `null`: se lanza.
 */
export interface LecturaPublicaDePedidos {
  porToken(token: string): Promise<Readonly<{ empresaId: string; pedidoId: string }> | null>;
  /** 0281: qué envío de qué pedido es ese identificador del proveedor de correo, o `null` (otro mail del sistema). */
  porIdDeEnvio(
    idDelProveedor: string,
  ): Promise<Readonly<{ empresaId: string; pedidoId: string; numeroDeEnvio: number }> | null>;
}

const FORMA_DEL_ID_DE_ENVIO = /^[A-Za-z0-9_-]{1,100}$/; // fuente-unica: ajeno — la forma del id de un correo en el proveedor, la misma del CHECK de 0196
const FORMA_DEL_TOKEN = /^[0-9a-f]{32}$/; // fuente-unica: ajeno — 128 bits en hexadecimal: la forma del token de respuesta de 0196

export function crearLecturaPublicaDePedidos(db: {
  withTables<T extends object>(): Kysely<T & PublicoDePedidoDb>;
}): LecturaPublicaDePedidos {
  const k = db.withTables<object>();
  return {
    async porIdDeEnvio(idDelProveedor) {
      if (!FORMA_DEL_ID_DE_ENVIO.test(idDelProveedor)) return null;
      await sql`select set_config('app.id_de_envio', ${idDelProveedor}, true)`.execute(k);
      const fila = await k
        .selectFrom("envio_de_pedido")
        .select(["empresa_id", "pedido_id", "numero_de_envio"])
        .where("id_del_proveedor", "=", idDelProveedor)
        .executeTakeFirst();
      return fila === undefined
        ? null
        : {
            empresaId: fila.empresa_id,
            pedidoId: fila.pedido_id,
            numeroDeEnvio: fila.numero_de_envio,
          };
    },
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
