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
  /** 0336: cuándo se marcó «enviado por otro medio», o `null`. */
  otroMedioDe(empresa: EmpresaId, pedidoId: string): Promise<Date | null>;
  /** `false` si ya estaba marcado (doble toque o dos personas a la vez). */
  anotarOtroMedio(empresa: EmpresaId, pedidoId: string, por: PersonaId): Promise<boolean>;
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
  /** Guarda si el pago registrado es el de ese pedido. */
  anotarRespuestaDelPago(
    empresa: EmpresaId,
    respuesta: Readonly<{ pagoId: string; pedidoId: string; esDelPedido: boolean; por: PersonaId }>,
  ): Promise<void>;
  /** Lo que se contestó al registrar ese pago sobre ese pedido, o `null` si no se preguntó. */
  elPagoEsDelPedido(empresa: EmpresaId, pagoId: string, pedidoId: string): Promise<boolean | null>;
  /** Lo contestado al registrar un pago a cuenta, una fila por factura pedida que imputa. */
  anotarRespuestaDelPagoACuenta(
    empresa: EmpresaId,
    respuesta: Readonly<{
      pagoId: string;
      comprobanteId: string;
      pedidoId: string;
      esDelPedido: boolean;
      por: PersonaId;
    }>,
  ): Promise<void>;
  /** Los pagos a cuenta vigentes (sin anular) que imputaron esa factura y se declararon fuera del pedido. */
  pagosACuentaPorFuera(
    empresa: EmpresaId,
    pedidoId: string,
    comprobanteId: string,
  ): Promise<readonly string[]>;
  /** Lo contestado al aplicar un anticipo a una factura pedida, por la clave del intento. */
  anotarRespuestaDeLaAplicacion(
    empresa: EmpresaId,
    respuesta: Readonly<{
      clave: string;
      pagoId: string;
      comprobanteId: string;
      pedidoId: string;
      esDelPedido: boolean;
      por: PersonaId;
    }>,
  ): Promise<void>;
  /** Lo que se contestó en esa aplicación, o `null` si no se preguntó. */
  respuestaDeLaAplicacion(
    empresa: EmpresaId,
    clave: string,
  ): Promise<Readonly<{ pedidoId: string; esDelPedido: boolean }> | null>;
  /** Los pagos (sin anular) de los que se aplicó algo a esa factura declarándolo fuera del pedido. Si hoy sigue aplicado lo dice el libro. */
  aplicacionesPorFuera(
    empresa: EmpresaId,
    pedidoId: string,
    comprobanteId: string,
  ): Promise<readonly string[]>;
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
    async otroMedioDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return null;
      const fila = await db
        .selectFrom("envio_por_otro_medio")
        .select("registrado_en")
        .where("empresa_id", "=", empresa)
        .where("pedido_id", "=", pedidoId)
        .executeTakeFirst();
      return fila?.registrado_en ?? null;
    },
    async anotarOtroMedio(empresa, pedidoId, por) {
      const r = await db
        .insertInto("envio_por_otro_medio")
        .values({ empresa_id: empresa, pedido_id: pedidoId, registrado_por: por })
        .onConflict((c) => c.columns(["empresa_id", "pedido_id"]).doNothing())
        .executeTakeFirst();
      return r.numInsertedOrUpdatedRows === 1n;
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
    async anotarRespuestaDelPago(empresa, respuesta) {
      await db
        .insertInto("respuesta_de_pago_sobre_pedido")
        .values({
          empresa_id: empresa,
          pago_id: respuesta.pagoId,
          pedido_id: respuesta.pedidoId,
          es_del_pedido: respuesta.esDelPedido,
          respondido_por: respuesta.por,
        })
        .execute();
    },
    async elPagoEsDelPedido(empresa, pagoId, pedidoId) {
      if (!esUuid(pagoId) || !esUuid(pedidoId)) return null;
      const fila = await db
        .selectFrom("respuesta_de_pago_sobre_pedido as r")
        .select("r.es_del_pedido as es_del_pedido")
        .where("r.empresa_id", "=", empresa)
        .where("r.pago_id", "=", pagoId)
        .where("r.pedido_id", "=", pedidoId)
        .executeTakeFirst();
      return fila?.es_del_pedido ?? null;
    },
    async anotarRespuestaDelPagoACuenta(empresa, respuesta) {
      await db
        .insertInto("respuesta_de_pago_a_cuenta_sobre_pedido")
        .values({
          empresa_id: empresa,
          pago_id: respuesta.pagoId,
          comprobante_id: respuesta.comprobanteId,
          pedido_id: respuesta.pedidoId,
          es_del_pedido: respuesta.esDelPedido,
          respondido_por: respuesta.por,
        })
        .execute();
    },
    async pagosACuentaPorFuera(empresa, pedidoId, comprobanteId) {
      if (!esUuid(pedidoId) || !esUuid(comprobanteId)) return [];
      const filas = await db
        .selectFrom("respuesta_de_pago_a_cuenta_sobre_pedido as r")
        .select("r.pago_id as pago_id")
        .where("r.empresa_id", "=", empresa)
        .where("r.pedido_id", "=", pedidoId)
        .where("r.comprobante_id", "=", comprobanteId)
        .where("r.es_del_pedido", "=", false)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("pago_a_proveedor as e")
                .select("e.id")
                .where("e.empresa_id", "=", empresa)
                .whereRef("e.anula_a", "=", "r.pago_id"),
            ),
          ),
        )
        .orderBy("r.pago_id")
        .execute();
      return filas.map((f) => f.pago_id);
    },
    async anotarRespuestaDeLaAplicacion(empresa, respuesta) {
      await db
        .insertInto("respuesta_de_aplicacion_sobre_pedido")
        .values({
          empresa_id: empresa,
          clave: respuesta.clave,
          pago_id: respuesta.pagoId,
          comprobante_id: respuesta.comprobanteId,
          pedido_id: respuesta.pedidoId,
          es_del_pedido: respuesta.esDelPedido,
          respondido_por: respuesta.por,
        })
        .execute();
    },
    async respuestaDeLaAplicacion(empresa, clave) {
      if (!esUuid(clave)) return null;
      const fila = await db
        .selectFrom("respuesta_de_aplicacion_sobre_pedido as r")
        .select(["r.pedido_id as pedido_id", "r.es_del_pedido as es_del_pedido"])
        .where("r.empresa_id", "=", empresa)
        .where("r.clave", "=", clave)
        .executeTakeFirst();
      return fila === undefined
        ? null
        : { pedidoId: fila.pedido_id, esDelPedido: fila.es_del_pedido };
    },
    async aplicacionesPorFuera(empresa, pedidoId, comprobanteId) {
      if (!esUuid(pedidoId) || !esUuid(comprobanteId)) return [];
      const filas = await db
        .selectFrom("respuesta_de_aplicacion_sobre_pedido as r")
        .select("r.pago_id as pago_id")
        .distinct()
        .where("r.empresa_id", "=", empresa)
        .where("r.pedido_id", "=", pedidoId)
        .where("r.comprobante_id", "=", comprobanteId)
        .where("r.es_del_pedido", "=", false)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("pago_a_proveedor as e")
                .select("e.id")
                .where("e.empresa_id", "=", empresa)
                .whereRef("e.anula_a", "=", "r.pago_id"),
            ),
          ),
        )
        .orderBy("r.pago_id")
        .execute();
      return filas.map((f) => f.pago_id);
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
