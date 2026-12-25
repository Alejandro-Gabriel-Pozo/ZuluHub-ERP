import type { Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";
import type { ReenvioGuardado } from "./pedidos-guardados";

/** Lo que agrega 0281 sobre cada envío de un pedido: reenvíos, rebotes y qué versión de la cuenta salió. De solo inserción; todo filtra por empresa. */
export interface RepositorioDeEnviosDePedido {
  /** 0281: los reenvíos pedidos, del primero al último. */
  reenviosDe(empresa: EmpresaId, pedidoId: string): Promise<readonly ReenvioGuardado[]>;
  anotarReenvio(
    empresa: EmpresaId,
    pedidoId: string,
    reenvio: ReenvioGuardado & Readonly<{ por: PersonaId }>,
  ): Promise<void>;
  /** Los números de envío que rebotaron. */
  rebotesDe(empresa: EmpresaId, pedidoId: string): Promise<readonly number[]>;
  /** `false` si ese rebote ya estaba anotado (el aviso se repite). */
  anotarRebote(empresa: EmpresaId, pedidoId: string, numeroDeEnvio: number): Promise<boolean>;
  /** La versión de la cuenta que salió en ese envío, o `null`. */
  cuentaDelEnvio(
    empresa: EmpresaId,
    pedidoId: string,
    numeroDeEnvio: number,
  ): Promise<string | null>;
  anotarCuentaDelEnvio(
    empresa: EmpresaId,
    pedidoId: string,
    numeroDeEnvio: number,
    cuentaId: string,
  ): Promise<void>;
  /** ¿Algún envío de ese pedido llevó una cuenta? */
  llevoCuenta(empresa: EmpresaId, pedidoId: string): Promise<boolean>;
  /** La cuenta que salió en el último envío del pedido vigente de esa factura, o `null`. */
  cuentaPedidaDeLaFactura(empresa: EmpresaId, comprobanteId: string): Promise<string | null>;
}

export function crearRepositorioDeEnviosDePedido(
  db: Kysely<ComprasDb>,
  pedidoVigenteDeLaFactura: (empresa: EmpresaId, comprobanteId: string) => Promise<string | null>,
): RepositorioDeEnviosDePedido {
  return {
    async reenviosDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("reenvio_de_pedido as r")
        .select([
          "r.numero_de_envio as numero_de_envio",
          "r.motivo as motivo",
          "r.destinatario as destinatario",
        ])
        .where("r.empresa_id", "=", empresa)
        .where("r.pedido_id", "=", pedidoId)
        .orderBy("r.numero_de_envio")
        .execute();
      return filas.map((f) => ({
        numeroDeEnvio: f.numero_de_envio,
        motivo: f.motivo,
        destinatario: f.destinatario,
      }));
    },
    async anotarReenvio(empresa, pedidoId, reenvio) {
      await db
        .insertInto("reenvio_de_pedido")
        .values({
          empresa_id: empresa,
          pedido_id: pedidoId,
          numero_de_envio: reenvio.numeroDeEnvio,
          motivo: reenvio.motivo,
          destinatario: reenvio.destinatario,
          pedido_por: reenvio.por,
        })
        .execute();
    },
    async rebotesDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("rebote_de_pedido as r")
        .select("r.numero_de_envio as numero_de_envio")
        .where("r.empresa_id", "=", empresa)
        .where("r.pedido_id", "=", pedidoId)
        .orderBy("r.numero_de_envio")
        .execute();
      return filas.map((f) => f.numero_de_envio);
    },
    async anotarRebote(empresa, pedidoId, numeroDeEnvio) {
      const fila = await db
        .insertInto("rebote_de_pedido")
        .values({ empresa_id: empresa, pedido_id: pedidoId, numero_de_envio: numeroDeEnvio })
        .onConflict((c) => c.columns(["empresa_id", "pedido_id", "numero_de_envio"]).doNothing())
        .returning("pedido_id")
        .executeTakeFirst();
      return fila !== undefined;
    },
    async cuentaDelEnvio(empresa, pedidoId, numeroDeEnvio) {
      if (!esUuid(pedidoId)) return null;
      const fila = await db
        .selectFrom("pedido_cuenta as c")
        .select("c.cuenta_id as cuenta_id")
        .where("c.empresa_id", "=", empresa)
        .where("c.pedido_id", "=", pedidoId)
        .where("c.numero_de_envio", "=", numeroDeEnvio)
        .executeTakeFirst();
      return fila?.cuenta_id ?? null;
    },
    async anotarCuentaDelEnvio(empresa, pedidoId, numeroDeEnvio, cuentaId) {
      await db
        .insertInto("pedido_cuenta")
        .values({
          empresa_id: empresa,
          pedido_id: pedidoId,
          numero_de_envio: numeroDeEnvio,
          cuenta_id: cuentaId,
        })
        .onConflict((c) => c.columns(["empresa_id", "pedido_id", "numero_de_envio"]).doNothing())
        .execute();
    },
    async llevoCuenta(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return false;
      const fila = await db
        .selectFrom("pedido_cuenta as c")
        .select("c.cuenta_id as cuenta_id")
        .where("c.empresa_id", "=", empresa)
        .where("c.pedido_id", "=", pedidoId)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async cuentaPedidaDeLaFactura(empresa, comprobanteId) {
      const pedidoId = await pedidoVigenteDeLaFactura(empresa, comprobanteId);
      if (pedidoId === null) return null;
      const fila = await db
        .selectFrom("pedido_cuenta as c")
        .select("c.cuenta_id as cuenta_id")
        .where("c.empresa_id", "=", empresa)
        .where("c.pedido_id", "=", pedidoId)
        .orderBy("c.numero_de_envio", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila?.cuenta_id ?? null;
    },
  };
}
