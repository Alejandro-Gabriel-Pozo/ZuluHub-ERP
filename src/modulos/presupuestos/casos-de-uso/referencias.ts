import { createHash } from "node:crypto";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import {
  CLASES_DE_REFERENCIA,
  SITUACIONES_DE_REFERENCIA,
  tipoDeDocumentoDe,
  type ClaseDeReferencia,
  type SituacionDeReferencia,
} from "../dominio/referencia";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import type { ArchivoDeReferencia, Referencia } from "../persistencia/repositorio-de-referencias";
import { esId, prepararCaso, presupuestoBloqueado, type R } from "./comun";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeRegistrarReferencia = Readonly<{
  /** Lo genera la pantalla por intento: es la clave de idempotencia y parte de la clave del archivo. */
  id: string;
  presupuestoId: string;
  clase: string;
  situacion: string;
  /** El número que se vio al abrir la pantalla; 0 si no había nada cargado. */
  versionEsperada: number;
  /** El archivo, solo con `ARCHIVO`. */
  bytes?: Uint8Array | undefined;
}>;
export type SalidaDeRegistrarReferencia = Readonly<{
  /** La que rige después del pedido; `null` si se pidió quitar y no había nada. */
  referencia: Referencia | null;
  yaEstaba: boolean;
}>;

const ADMITEN = ["BORRADOR", "ENVIADO", "ACEPTADO"] as const;

type Pedido = Readonly<{
  id: string;
  clase: ClaseDeReferencia;
  situacion: SituacionDeReferencia;
  archivo: ArchivoDeReferencia | null;
}>;

type Mirado =
  | Readonly<{ hecho: SalidaDeRegistrarReferencia }>
  | Readonly<{ presupuesto: Presupuesto; persona: PersonaId; numero: number }>;

/**
 * Registrar la orden de compra o el expediente de un presupuesto (guard `presupuestos.registrar_respuesta`; 0225): adjuntar el archivo, confirmar que está sin adjuntarlo, o quitar. No depende de la
 * firma ni del envío (BORRADOR, ENVIADO o ACEPTADO) y no cambia el estado del presupuesto. Cada cambio es una fila nueva; lo anterior queda. El archivo se guarda FUERA de la transacción y después
 * de mirar el permiso. Repetición: el mismo id con lo mismo, o pedir lo que ya rige, devuelve `yaEstaba` sin escribir ni auditar. Concurrencia: dos pedidos distintos sobre lo mismo, entra uno.
 */
export function armarRegistrarReferencia(dependencias: DependenciasDePresupuestos) {
  const acciones = accionesDeCaso(DECLARACIONES.registrarReferenciaDePresupuesto);

  async function mirar(
    tx: TxDePresupuestos,
    contexto: ContextoOperativo,
    presupuestoId: string,
    versionEsperada: number,
    pedido: Pedido,
  ): Promise<R<Mirado>> {
    const { empresaId } = contexto;
    const previo = await prepararCaso(tx, contexto, dependencias.reglas, acciones);
    if (!previo.ok) return previo;
    const actual = await presupuestoBloqueado(tx, contexto, presupuestoId);
    if (!actual.ok) return actual;
    const presupuesto = actual.valor;
    const repo = tx.referenciasDePresupuesto;
    const vigente = await repo.vigente(empresaId, presupuesto.id, pedido.clase);
    const rige = (r: Referencia | null): boolean =>
      r === null
        ? pedido.situacion === "SIN_CARGAR"
        : r.situacion === pedido.situacion &&
          r.archivo?.huellaSha256 === pedido.archivo?.huellaSha256;
    const mismoPedido = await repo.porId(empresaId, pedido.id);
    if (mismoPedido !== null) {
      const igual =
        mismoPedido.presupuestoId === presupuesto.id &&
        mismoPedido.clase === pedido.clase &&
        rige(mismoPedido);
      return igual
        ? ok({ hecho: { referencia: vigente, yaEstaba: true } })
        : err("CLAVE_REUTILIZADA");
    }
    if (rige(vigente)) return ok({ hecho: { referencia: vigente, yaEstaba: true } });
    if ((vigente?.numero ?? 0) !== versionEsperada) return err("VERSION_DESACTUALIZADA");
    if (!ADMITEN.some((e) => e === presupuesto.estado)) return err("ESTADO_NO_LO_PERMITE");
    return ok({ presupuesto, persona: previo.valor.persona, numero: versionEsperada + 1 });
  }

  return async function registrarReferenciaDePresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarReferencia,
  ): Promise<R<SalidaDeRegistrarReferencia>> {
    const { empresaId } = contexto;
    if (!esId(entrada.id) || !esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
    const clase = CLASES_DE_REFERENCIA.find((c) => c === entrada.clase);
    const situacion = SITUACIONES_DE_REFERENCIA.find((s) => s === entrada.situacion);
    if (clase === undefined || situacion === undefined) return err("IDENTIFICADOR_INVALIDO");
    const esperada = entrada.versionEsperada;
    if (!Number.isSafeInteger(esperada) || esperada < 0) return err("VERSION_DESACTUALIZADA");
    const id = entrada.id.toLowerCase();
    let archivo: ArchivoDeReferencia | null = null;
    if (situacion === "ARCHIVO") {
      const bytes = entrada.bytes ?? new Uint8Array();
      const tipo = tipoDeDocumentoDe(bytes);
      if (!tipo.ok) return tipo;
      archivo = {
        tipo: tipo.valor,
        tamanoEnBytes: bytes.length,
        huellaSha256: createHash("sha256").update(bytes).digest("hex"),
        clave: `archivos/${empresaId}/${id}`,
      };
    }
    const pedido: Pedido = { id, clase, situacion, archivo };
    const enTransaccion = <T>(trabajo: (tx: TxDePresupuestos) => Promise<R<T>>) =>
      dependencias.transacciones.ejecutar({ contexto }, trabajo);

    if (archivo !== null) {
      // El permiso y el estado se miran ANTES de tocar el almacén: quien no puede cargar no deja ni un objeto.
      const antes = await enTransaccion((tx) =>
        mirar(tx, contexto, entrada.presupuestoId, esperada, pedido),
      );
      if (!antes.ok) return antes;
      if ("hecho" in antes.valor) return ok(antes.valor.hecho);
      try {
        const guardado = await dependencias.almacen?.guardar({
          clave: archivo.clave,
          bytes: entrada.bytes as Uint8Array,
          tipoDeContenido: archivo.tipo,
        });
        if (guardado?.tipo === "OTRO_CONTENIDO") return err("CLAVE_REUTILIZADA");
        if (guardado?.tipo !== "GUARDADO") return err("ALMACEN_NO_DISPONIBLE");
      } catch {
        return err("ALMACEN_NO_DISPONIBLE");
      }
    }

    return enTransaccion(async (tx): Promise<R<SalidaDeRegistrarReferencia>> => {
      const mirado = await mirar(tx, contexto, entrada.presupuestoId, esperada, pedido);
      if (!mirado.ok) return mirado;
      if ("hecho" in mirado.valor) return ok(mirado.valor.hecho);
      const { presupuesto, persona, numero } = mirado.valor;
      const referencia: Referencia = {
        id,
        presupuestoId: presupuesto.id,
        sucursalId: presupuesto.sucursalId,
        clase,
        numero,
        situacion,
        revision: presupuesto.revision,
        archivo,
        registradaPor: persona,
        registradaEn: contexto.ahora,
      };
      // El id es de otra empresa (no se ve): no se escribe nada.
      if (!(await tx.referenciasDePresupuesto.insertar(empresaId, referencia))) {
        return err("CLAVE_REUTILIZADA");
      }
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: persona,
        accion: "PRESUPUESTO_REFERENCIA_REGISTRADA",
        entidad: "referencia_de_presupuesto",
        entidadId: referencia.id,
        antes: null,
        despues: {
          presupuestoId: presupuesto.id,
          clase,
          situacion,
          numero,
          huellaDelArchivo: archivo?.huellaSha256 ?? null,
        },
      });
      return ok({ referencia, yaEstaba: false });
    });
  };
}
