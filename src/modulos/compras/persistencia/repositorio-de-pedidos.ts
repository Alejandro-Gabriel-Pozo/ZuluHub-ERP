import { sql, type Kysely } from "kysely";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";
import type {
  DestinatarioVigente,
  LineaDePedido,
  ArchivoDePedido,
  PedidoGuardado,
  PedidoNuevo,
  EnvioRegistrado,
  EnvioNuevo,
  ReenvioGuardado,
  FiltroDePedidos,
} from "./pedidos-guardados";

/**
 * Los pedidos de pago (0196), de solo inserción. Los bloqueos son los de la base (el mismo texto): `pedido-envio:<empresa>:<pedido>` serializa registrar un envío con anular el pedido, y el número del
 * pedido lo asigna el disparador bajo `pedido-numero:<empresa>`. Registrar un envío toma ese bloqueo ANTES de calcular el número de intento, así dos reintentos a la vez no chocan por la única `(empresa, pedido, intento)`.
 */
export interface RepositorioDePedidos {
  destinatarioVigente(empresa: EmpresaId): Promise<DestinatarioVigente | null>;
  /**
   * Agrega la versión siguiente del destinatario, salvo que la vigente ya sea esa misma dirección (`creado: false`). Toma el MISMO bloqueo que el disparador de la base (`destinatario:<empresa>`) ANTES de mirar la
   * vigente: dos pedidos iguales a la vez dejan UNA versión y dos distintos dejan dos, sin chocar por la versión.
   */
  agregarDestinatario(
    empresa: EmpresaId,
    direccion: string,
    por: PersonaId,
  ): Promise<DestinatarioVigente & Readonly<{ creado: boolean }>>;
  /** Crea el pedido con sus líneas y sus archivos. Devuelve el id y el número visible que le dio la base (el id lo genera la base: UUID v7). */
  insertar(
    empresa: EmpresaId,
    pedido: PedidoNuevo,
  ): Promise<Readonly<{ id: string; numero: number }>>;
  /** El id del pedido VIGENTE (original sin espejo) que ya pide esa factura, o `null`. */
  pedidoVigenteDeLaFactura(empresa: EmpresaId, comprobanteId: string): Promise<string | null>;
  porClave(empresa: EmpresaId, clave: string): Promise<PedidoGuardado | null>;
  porId(empresa: EmpresaId, id: string): Promise<PedidoGuardado | null>;
  lineasDe(empresa: EmpresaId, pedidoId: string): Promise<readonly LineaDePedido[]>;
  archivosDe(empresa: EmpresaId, pedidoId: string): Promise<readonly ArchivoDePedido[]>;
  /** El id del espejo que anuló ese pedido, o `null` si sigue vigente. */
  espejoDe(empresa: EmpresaId, pedidoId: string): Promise<string | null>;
  /** Anula el pedido con una fila espejo (bloquea el pedido antes). Devuelve el id del espejo. */
  anular(
    empresa: EmpresaId,
    original: PedidoGuardado,
    datos: Readonly<{ motivo: string; por: PersonaId; clave: string; huella: string }>,
  ): Promise<string>;
  /** Toma el bloqueo del pedido (el de registrar un envío y anular): lo pide el caso de uso que decide «¿se envía o está anulado?». */
  bloquearElPedido(empresa: EmpresaId, pedidoId: string): Promise<void>;
  /** Registra un intento de envío con el número siguiente (bloquea el pedido antes). */
  registrarEnvio(empresa: EmpresaId, envio: EnvioNuevo): Promise<EnvioRegistrado>;
  enviosDe(empresa: EmpresaId, pedidoId: string): Promise<readonly EnvioRegistrado[]>;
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
  /** La cuenta que salió en el último envío del pedido vigente de esa factura, o `null`. */
  cuentaPedidaDeLaFactura(empresa: EmpresaId, comprobanteId: string): Promise<string | null>;
  /** Los pedidos ORIGINALES de la empresa, del más nuevo al más viejo. */
  listar(empresa: EmpresaId, filtro: FiltroDePedidos): Promise<readonly PedidoGuardado[]>;
}

const textoDelBloqueoDelPedido = (empresa: string, pedidoId: string): string =>
  `pedido-envio:${empresa}:${pedidoId}`;

type FilaDePedido = {
  id: string;
  numero: number | null;
  proveedor_id: string;
  nota: string | null;
  destinatario: string;
  token_de_respuesta: string | null;
  total: string;
  clave_idempotencia: string;
  huella: string;
  anula_a: string | null;
  motivo_de_anulacion: string | null;
  registrado_por: string;
  registrado_en: Date;
};

const aPedido = (f: FilaDePedido): PedidoGuardado => ({
  id: f.id,
  numero: f.numero,
  proveedorId: f.proveedor_id,
  nota: f.nota,
  destinatario: f.destinatario,
  tokenDeRespuesta: f.token_de_respuesta,
  total: f.total,
  claveDeIdempotencia: f.clave_idempotencia,
  huella: f.huella,
  anulaA: f.anula_a,
  motivoDeAnulacion: f.motivo_de_anulacion,
  registradoPor: f.registrado_por,
  registradoEn: f.registrado_en,
});

export function crearRepositorioDePedidos(db: Kysely<ComprasDb>): RepositorioDePedidos {
  const pedidos = () =>
    db
      .selectFrom("pedido_de_pago as p")
      .select([
        "p.id as id",
        "p.numero as numero",
        "p.proveedor_id as proveedor_id",
        "p.nota as nota",
        "p.destinatario as destinatario",
        "p.token_de_respuesta as token_de_respuesta",
        "p.total as total",
        "p.clave_idempotencia as clave_idempotencia",
        "p.huella as huella",
        "p.anula_a as anula_a",
        "p.motivo_de_anulacion as motivo_de_anulacion",
        "p.registrado_por as registrado_por",
        "p.registrado_en as registrado_en",
      ]);
  const bloquear = async (empresa: EmpresaId, pedidoId: string): Promise<void> => {
    await sql`select pg_advisory_xact_lock(hashtextextended(${textoDelBloqueoDelPedido(empresa, pedidoId)}, 0))`.execute(
      db,
    );
  };
  const aEnvio = (f: {
    numero_de_envio: number;
    intento: number;
    resultado: EnvioRegistrado["resultado"];
    id_del_proveedor: string | null;
    message_id: string | null;
    motivo: string | null;
    registrado_en: Date;
  }): EnvioRegistrado => ({
    intento: f.intento,
    numeroDeEnvio: f.numero_de_envio,
    resultado: f.resultado,
    idDelProveedor: f.id_del_proveedor,
    messageId: f.message_id,
    motivo: f.motivo,
    registradoEn: f.registrado_en,
  });

  return {
    async destinatarioVigente(empresa) {
      const fila = await db
        .selectFrom("destinatario_de_pedidos as d")
        .select(["d.version as version", "d.direccion as direccion"])
        .where("d.empresa_id", "=", empresa)
        .orderBy("d.version", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila === undefined ? null : { version: fila.version, direccion: fila.direccion };
    },
    async agregarDestinatario(empresa, direccion, por) {
      await sql`select pg_advisory_xact_lock(hashtextextended(${`destinatario:${empresa}`}, 0))`.execute(
        db,
      );
      const vigente = await this.destinatarioVigente(empresa);
      if (vigente !== null && vigente.direccion === direccion) return { ...vigente, creado: false };
      const version = (vigente?.version ?? 0) + 1;
      await db
        .insertInto("destinatario_de_pedidos")
        .values({ empresa_id: empresa, version, direccion, cargado_por: por })
        .execute();
      return { version, direccion, creado: true };
    },
    async insertar(empresa, pedido) {
      const creado = await db
        .insertInto("pedido_de_pago")
        .values({
          empresa_id: empresa,
          proveedor_id: pedido.proveedorId,
          nota: pedido.nota,
          destinatario: pedido.destinatario,
          token_de_respuesta: pedido.tokenDeRespuesta,
          total: pedido.total,
          moneda: ARS,
          clave_idempotencia: pedido.claveDeIdempotencia,
          huella: pedido.huella,
          anula_a: null,
          motivo_de_anulacion: null,
          registrado_por: pedido.registradoPor,
        })
        // `ON CONFLICT DO NOTHING` y no un choque seco: con la clave ya usada por otra transacción a la vez, la base (SERIALIZABLE) aborta esta con 40001 y el reintento ve el pedido hecho (`yaExistia`) en vez de un error de unicidad.
        .onConflict((c) => c.columns(["empresa_id", "clave_idempotencia"]).doNothing())
        .returning(["id", "numero"])
        .executeTakeFirst();
      if (creado === undefined)
        throw new Error("el pedido no se pudo guardar: la clave ya estaba usada");
      let orden = 0;
      for (const linea of pedido.lineas) {
        orden += 1;
        await db
          .insertInto("pedido_de_pago_factura")
          .values({
            empresa_id: empresa,
            pedido_id: creado.id,
            numero: orden,
            comprobante_id: linea.comprobanteId,
            importe_pedido: linea.importe,
          })
          .execute();
      }
      for (const archivo of pedido.archivos) {
        await db
          .insertInto("pedido_de_pago_archivo")
          .values({
            empresa_id: empresa,
            pedido_id: creado.id,
            adjunto_id: archivo.adjuntoId,
            tamano_en_bytes: archivo.tamanoEnBytes,
          })
          .execute();
      }
      if (creado.numero === null) throw new Error("la base no asignó número al pedido");
      return { id: creado.id, numero: Number(creado.numero) };
    },
    async pedidoVigenteDeLaFactura(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return null;
      const fila = await db
        .selectFrom("pedido_de_pago_factura as l")
        .innerJoin("pedido_de_pago as p", (unir) =>
          unir.onRef("p.id", "=", "l.pedido_id").onRef("p.empresa_id", "=", "l.empresa_id"),
        )
        .select("p.id as id")
        .where("l.empresa_id", "=", empresa)
        .where("l.comprobante_id", "=", comprobanteId)
        .where("p.anula_a", "is", null)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("pedido_de_pago as e")
                .select("e.id")
                .whereRef("e.empresa_id", "=", "p.empresa_id")
                .whereRef("e.anula_a", "=", "p.id"),
            ),
          ),
        )
        .limit(1)
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async porClave(empresa, clave) {
      const fila = await pedidos()
        .where("p.empresa_id", "=", empresa)
        .where("p.clave_idempotencia", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : aPedido(fila);
    },
    async porId(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await pedidos()
        .where("p.empresa_id", "=", empresa)
        .where("p.id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aPedido(fila);
    },
    async lineasDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("pedido_de_pago_factura as l")
        .select(["l.comprobante_id as comprobante_id", "l.importe_pedido as importe_pedido"])
        .where("l.empresa_id", "=", empresa)
        .where("l.pedido_id", "=", pedidoId)
        .orderBy("l.numero")
        .execute();
      return filas.map((f) => ({ comprobanteId: f.comprobante_id, importe: f.importe_pedido }));
    },
    async archivosDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("pedido_de_pago_archivo as a")
        .select(["a.adjunto_id as adjunto_id", "a.tamano_en_bytes as tamano_en_bytes"])
        .where("a.empresa_id", "=", empresa)
        .where("a.pedido_id", "=", pedidoId)
        .orderBy("a.adjunto_id")
        .execute();
      return filas.map((f) => ({
        adjuntoId: f.adjunto_id,
        tamanoEnBytes: Number(f.tamano_en_bytes),
      }));
    },
    async espejoDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return null;
      const fila = await db
        .selectFrom("pedido_de_pago as p")
        .select("p.id")
        .where("p.empresa_id", "=", empresa)
        .where("p.anula_a", "=", pedidoId)
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async anular(empresa, original, datos) {
      await bloquear(empresa, original.id);
      const fila = await db
        .insertInto("pedido_de_pago")
        .values({
          empresa_id: empresa,
          proveedor_id: original.proveedorId,
          nota: null,
          destinatario: original.destinatario,
          token_de_respuesta: null,
          total: original.total,
          moneda: ARS,
          clave_idempotencia: datos.clave,
          huella: datos.huella,
          anula_a: original.id,
          motivo_de_anulacion: datos.motivo,
          registrado_por: datos.por,
        })
        // Igual que al crear: dos anulaciones a la vez no chocan en seco; la perdedora se reintenta y ve el espejo.
        .onConflict((c) => c.columns(["empresa_id", "anula_a"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      if (fila === undefined) throw new Error("el pedido ya estaba anulado");
      return fila.id;
    },
    async bloquearElPedido(empresa, pedidoId) {
      await bloquear(empresa, pedidoId);
    },
    async registrarEnvio(empresa, envio) {
      await bloquear(empresa, envio.pedidoId);
      const siguiente = await db
        .selectFrom("envio_de_pedido as e")
        .select((eb) => eb.fn.max("e.intento").as("maximo"))
        .where("e.empresa_id", "=", empresa)
        .where("e.pedido_id", "=", envio.pedidoId)
        .executeTakeFirst();
      const intento = Number(siguiente?.maximo ?? 0) + 1;
      const fila = await db
        .insertInto("envio_de_pedido")
        .values({
          empresa_id: empresa,
          pedido_id: envio.pedidoId,
          intento,
          resultado: envio.resultado,
          id_del_proveedor: envio.idDelProveedor,
          message_id: envio.messageId,
          motivo: envio.motivo,
          numero_de_envio: envio.numeroDeEnvio,
        })
        .returning([
          "numero_de_envio",
          "intento",
          "resultado",
          "id_del_proveedor",
          "message_id",
          "motivo",
          "registrado_en",
        ])
        .executeTakeFirstOrThrow();
      return aEnvio(fila);
    },
    async enviosDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("envio_de_pedido as e")
        .select([
          "e.numero_de_envio as numero_de_envio",
          "e.intento as intento",
          "e.resultado as resultado",
          "e.id_del_proveedor as id_del_proveedor",
          "e.message_id as message_id",
          "e.motivo as motivo",
          "e.registrado_en as registrado_en",
        ])
        .where("e.empresa_id", "=", empresa)
        .where("e.pedido_id", "=", pedidoId)
        .orderBy("e.intento")
        .execute();
      return filas.map(aEnvio);
    },
    async reenviosDe(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("reenvio_de_pedido as r")
        .select(["r.numero_de_envio as numero_de_envio", "r.destinatario as destinatario"])
        .where("r.empresa_id", "=", empresa)
        .where("r.pedido_id", "=", pedidoId)
        .orderBy("r.numero_de_envio")
        .execute();
      return filas.map((f) => ({
        numeroDeEnvio: f.numero_de_envio,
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
    async cuentaPedidaDeLaFactura(empresa, comprobanteId) {
      const pedidoId = await this.pedidoVigenteDeLaFactura(empresa, comprobanteId);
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
    async listar(empresa, filtro) {
      let consulta = pedidos().where("p.empresa_id", "=", empresa).where("p.anula_a", "is", null);
      if (filtro.proveedorId !== undefined) {
        if (!esUuid(filtro.proveedorId)) return [];
        consulta = consulta.where("p.proveedor_id", "=", filtro.proveedorId);
      }
      const filas = await consulta
        .orderBy("p.registrado_en", "desc")
        .orderBy("p.id", "desc")
        .limit(filtro.limite)
        .execute();
      return filas.map(aPedido);
    },
  };
}
