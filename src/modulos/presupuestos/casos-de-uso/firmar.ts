import { createHash } from "node:crypto";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { puedePasarA } from "../dominio/estados";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import {
  dibujarDocumento,
  materialDelDocumento,
  type MaterialDelDocumento,
} from "./armar-documento";
import {
  dejarConstancia,
  esId,
  esVersion,
  prepararCaso,
  presupuestoBloqueado,
  type R,
} from "./comun";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeFirmarPresupuesto = Readonly<{
  presupuestoId: string;
  versionEsperada: number;
  /** Uno nuevo por intento, puesto por el servidor: es el id de la emisión y la clave del PDF, así un intento fallido nunca pisa el de una emisión confirmada. */
  emisionId: string;
}>;
export type SalidaDeFirmar = Readonly<{ presupuesto: Presupuesto; yaEstaba: boolean }>;

type Mirado =
  | Readonly<{ hecho: SalidaDeFirmar }>
  | Readonly<{ presupuesto: Presupuesto; material: MaterialDelDocumento }>;

/**
 * Firmar y marcar como enviado (guard `presupuestos.emitir`). El PDF se arma y se guarda FUERA de la transacción; después, en UNA transacción, se escribe la emisión, pasa a ENVIADO y se audita,
 * solo si el presupuesto y la plantilla siguen como cuando se dibujó (`VERSION_DESACTUALIZADA` si no). Repetición (`YA_ESTABA`): un presupuesto ya firmado devuelve lo vigente, sin dibujar, escribir
 * ni auditar. Dos firmas a la vez: una emisión. Un intento que falla deja a lo sumo un PDF que nadie cita.
 */
export function armarFirmarPresupuesto(dependencias: DependenciasDePresupuestos) {
  const acciones = accionesDeCaso(DECLARACIONES.firmarPresupuesto);

  /** Lo que hay hoy: ya firmado, o el material para dibujar. */
  async function mirar(
    tx: TxDePresupuestos,
    contexto: ContextoOperativo,
    entrada: EntradaDeFirmarPresupuesto,
  ): Promise<R<Mirado & Readonly<{ persona: PersonaId }>>> {
    const previo = await prepararCaso(tx, contexto, dependencias.reglas, acciones);
    if (!previo.ok) return previo;
    const actual = await presupuestoBloqueado(tx, contexto, entrada.presupuestoId);
    if (!actual.ok) return actual;
    const presupuesto = actual.valor;
    const persona = previo.valor.persona;
    if (
      (await tx.emisionesDePresupuesto.delPresupuesto(contexto.empresaId, presupuesto.id)) !== null
    ) {
      return ok({ persona, hecho: { presupuesto, yaEstaba: true } });
    }
    if (presupuesto.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
    if (!puedePasarA(presupuesto.estado, "ENVIADO")) return err("ESTADO_NO_LO_PERMITE");
    const material = await materialDelDocumento(tx, contexto, presupuesto);
    if (!material.ok) return material;
    const { razonSocial, domicilio } = material.valor.documento.membrete;
    // Sin Datos fiscales confirmados no se firma: el PDF saldría sin quién lo emite.
    if (razonSocial === null || domicilio === null) return err("FALTAN_DATOS_FISCALES");
    return ok({ persona, presupuesto, material: material.valor });
  }

  return async function firmarPresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeFirmarPresupuesto,
  ): Promise<R<SalidaDeFirmar>> {
    const { empresaId } = contexto;
    if (!esId(entrada.presupuestoId) || !esId(entrada.emisionId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const antes = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      mirar(tx, contexto, entrada),
    );
    if (!antes.ok) return antes;
    if ("hecho" in antes.valor) return ok(antes.valor.hecho);
    const { material } = antes.valor;
    const membrete = material.documento.membrete;

    const pdf = await dibujarDocumento(dependencias, material, contexto.ahora, contexto.ahora);
    if (!pdf.ok) return pdf;
    const emisionId = entrada.emisionId.toLowerCase();
    const clave = `archivos/${empresaId}/${emisionId}`;
    try {
      // `dibujarDocumento` ya exigió el almacén.
      const guardado = await dependencias.almacen?.guardar({
        clave,
        bytes: pdf.valor,
        tipoDeContenido: "application/pdf",
      });
      if (guardado?.tipo !== "GUARDADO") return err("ALMACEN_NO_DISPONIBLE");
    } catch {
      return err("ALMACEN_NO_DISPONIBLE");
    }

    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeFirmar>> => {
        const ahora = await mirar(tx, contexto, entrada);
        if (!ahora.ok) return ahora;
        if ("hecho" in ahora.valor) return ok(ahora.valor.hecho);
        const { presupuesto, persona } = ahora.valor;
        // Si mientras se dibujaba cambió la plantilla o algún dato del membrete, el PDF ya no es el que rige: se vuelve a intentar.
        if (
          ahora.valor.material.plantillaId !== material.plantillaId ||
          JSON.stringify(ahora.valor.material.documento.membrete) !== JSON.stringify(membrete)
        ) {
          return err("VERSION_DESACTUALIZADA");
        }
        const emision = {
          id: emisionId,
          presupuestoId: presupuesto.id,
          sucursalId: presupuesto.sucursalId,
          revision: presupuesto.revision,
          plantillaId: material.plantillaId,
          // Lo que se imprimió, tal como se leyó (`mirar` ya exigió razón social y domicilio).
          membrete: {
            ...membrete,
            razonSocial: membrete.razonSocial as string,
            domicilio: membrete.domicilio as string,
          },
          tamanoEnBytes: pdf.valor.length,
          huellaSha256: createHash("sha256").update(pdf.valor).digest("hex"),
          clave,
          firmadaPor: persona,
          firmadaEn: contexto.ahora,
        };
        await tx.emisionesDePresupuesto.insertar(empresaId, emision);
        const enviado = await tx.presupuestos.cambiarEstado(empresaId, presupuesto, {
          estado: "ENVIADO",
          persona,
          ahora: contexto.ahora,
        });
        // La fila está tomada y la versión ya se comprobó: que no cambie es un defecto, y la transacción se deshace.
        if (enviado === null) throw new Error("no se pudo marcar como enviado");
        await dejarConstancia(
          tx,
          contexto,
          persona,
          "PRESUPUESTO_ENVIADO",
          enviado,
          { estado: presupuesto.estado },
          { emisionId, plantillaId: emision.plantillaId, huellaDelPdf: emision.huellaSha256 },
        );
        return ok({ presupuesto: enviado, yaEstaba: false });
      },
    );
  };
}
