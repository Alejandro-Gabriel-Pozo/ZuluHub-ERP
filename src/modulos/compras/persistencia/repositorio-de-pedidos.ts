import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type DestinatarioVigente = Readonly<{ version: number; direccion: string }>;

export type LineaDePedido = Readonly<{
  comprobanteId: string;
  /** Texto decimal con dos decimales: lo que se pide pagar de esa factura. */
  importe: string;
}>;

export type ArchivoDePedido = Readonly<{ adjuntoId: string; tamanoEnBytes: number }>;

export type PedidoGuardado = Readonly<{
  id: string;
  /** `null` solo en el espejo (la anulación). */
  numero: number | null;
  proveedorId: string;
  nota: string | null;
  destinatario: string;
  /** El secreto de la dirección de respuesta: solo lo lee el trabajo que arma el mail. Nunca va a una pantalla, a un registro ni a la auditoría. */
  tokenDeRespuesta: string | null;
  total: string;
  claveDeIdempotencia: string;
  huella: string;
  anulaA: string | null;
  motivoDeAnulacion: string | null;
  registradoPor: string;
  registradoEn: Date;
}>;

export type PedidoNuevo = Readonly<{
  proveedorId: string;
  nota: string | null;
  destinatario: string;
  tokenDeRespuesta: string;
  total: string;
  claveDeIdempotencia: string;
  huella: string;
  registradoPor: PersonaId;
  lineas: readonly LineaDePedido[];
  archivos: readonly ArchivoDePedido[];
}>;

export type EnvioRegistrado = Readonly<{
  intento: number;
  resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  idDelProveedor: string | null;
  messageId: string | null;
  motivo: string | null;
  registradoEn: Date;
}>;

export type EnvioNuevo = Readonly<{
  pedidoId: string;
  resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
  idDelProveedor: string | null;
  messageId: string | null;
  motivo: string | null;
}>;

/** Los filtros de la lista: solo vigentes (sin espejo) o todos, y un proveedor. */
export type FiltroDePedidos = Readonly<{ proveedorId?: string | undefined; limite: number }>;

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
    intento: number;
    resultado: EnvioRegistrado["resultado"];
    id_del_proveedor: string | null;
    message_id: string | null;
    motivo: string | null;
    registrado_en: Date;
  }): EnvioRegistrado => ({
    intento: f.intento,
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
        })
        .returning([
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
