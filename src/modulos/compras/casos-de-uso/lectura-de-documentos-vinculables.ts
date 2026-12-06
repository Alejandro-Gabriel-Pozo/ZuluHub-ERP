import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { importeComparable, topeDeLaDiferencia } from "../dominio/cobertura-de-diferencias";
import { textoDeCantidad, textoDeImporte } from "../dominio/decimal";
import { esUuid } from "../dominio/identificadores";
import type { TxDeConsultasDeCompras } from "./contrato";

/**
 * Lo que ofrece el selector «Vincular» de una diferencia que espera un documento (DIF-2): los documentos que la base aceptaría vincular HOY, sin tomar cerraduras (la verdad la dice la base al
 * vincular: esto solo ordena la lista). Mismo proveedor que la factura de origen, vigentes, de la clase que corresponde a lo pedido, dentro del alcance de sucursal de quien pide, y con algo por cubrir;
 * una devolución solo si la diferencia es «de más» y la línea es del artículo de la diferencia. Los importes son los que le quedan al documento, en pesos (texto decimal). Solo lee.
 */

const CANTIDAD_DE_CANDIDATOS = 50;

export type EntradaDeListarDocumentosVinculables = Readonly<{ diferenciaId: string }>;

export type DocumentoVinculable =
  | Readonly<{
      tipo: "COMPROBANTE";
      comprobanteId: string;
      clase: string;
      tipoDeComprobante: string | null;
      puntoDeVenta: number | null;
      numero: number | null;
      fecha: string | null;
      /** Lo que le queda por cubrir, en pesos con la base de la diferencia (con la diferencia sin importe, lo que vale el documento). */
      leQueda: string;
    }>
  | Readonly<{
      tipo: "DEVOLUCION";
      devolucionId: string;
      numeroDeDevolucion: number;
      linea: number;
      fechaNegocio: string;
      /** La cantidad que le queda por cubrir, en la unidad de stock. */
      cantidadQueQueda: string;
    }>;

export type DocumentosVinculables = Readonly<{
  diferenciaId: string;
  /** La clase que se pidió (la resolución de la diferencia): decide qué se ofrece. */
  resolucion: string;
  documentos: readonly DocumentoVinculable[];
}>;

type RLectura<S> = Resultado<S, "IDENTIFICADOR_INVALIDO">;

const CLASE_POR_RESOLUCION = {
  NOTA_DE_CREDITO: "NOTA_DE_CREDITO",
  NOTA_DE_DEBITO: "NOTA_DE_DEBITO",
  FACTURA_COMPLEMENTARIA: "FACTURA",
} as const;

export async function listarDocumentosVinculablesDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeListarDocumentosVinculables,
): Promise<RLectura<DocumentosVinculables>> {
  if (!esUuid(entrada.diferenciaId)) return err("IDENTIFICADOR_INVALIDO");
  const { empresaId } = contexto;
  const diferencia = await tx.diferenciasDeCompra.obtener(empresaId, entrada.diferenciaId);
  const sucursales = await tx.autorizacion.sucursalesDelActor(contexto);
  // Fuera del alcance (el de la factura de origen) la diferencia no existe, igual que en el resto de las lecturas.
  if (
    diferencia === null ||
    !(await tx.comprobantesDeProveedor.enElAlcance(
      empresaId,
      diferencia.comprobanteId,
      sucursales,
      contexto.personaId,
    ))
  ) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const vacio = (): RLectura<DocumentosVinculables> =>
    ok({ diferenciaId: diferencia.id, resolucion: diferencia.resolucion ?? "", documentos: [] });
  if (diferencia.estado !== "ESPERANDO_DOCUMENTO" || diferencia.resolucion === null) return vacio();
  const origen = await tx.comprobantesDeProveedor.obtener(empresaId, diferencia.comprobanteId);
  if (origen === null) return vacio();
  const pedido = {
    proveedorId: origen.proveedorId,
    comprobanteDeOrigen: origen.id,
    diferenciaId: diferencia.id,
    sucursales,
    personaId: contexto.personaId,
    limite: CANTIDAD_DE_CANDIDATOS,
  } as const;
  const tope = topeDeLaDiferencia(diferencia.importeDeDiferencia) ?? 0n;
  const deMas = (diferencia.importeDeDiferencia ?? "0").trim().startsWith("-") === false;

  if (diferencia.resolucion === "DEVOLUCION") {
    // Una devolución cubre lo facturado de más; con una diferencia «de menos» no hay nada que ofrecer (la base también lo rechaza).
    if (!deMas) return vacio();
    const lineas = await tx.vinculosDeDiferencia.devolucionesCandidatas(empresaId, {
      ...pedido,
      clase: null,
    });
    return ok({
      diferenciaId: diferencia.id,
      resolucion: diferencia.resolucion,
      documentos: lineas.map((l) => ({
        tipo: "DEVOLUCION" as const,
        devolucionId: l.devolucionId,
        numeroDeDevolucion: l.numeroDeDevolucion,
        linea: l.linea,
        fechaNegocio: l.fechaNegocio,
        cantidadQueQueda: textoDeCantidad(l.cantidadQueQueda),
      })),
    });
  }
  const clase = CLASE_POR_RESOLUCION[diferencia.resolucion as keyof typeof CLASE_POR_RESOLUCION];
  if (clase === undefined) return vacio();
  // Sentido: facturado de más ⇒ nota de crédito; facturado de menos ⇒ nota de débito o factura complementaria (los mismos que valida la base).
  if (diferencia.importeDeDiferencia !== null && tope > 0n) {
    if (deMas && clase !== "NOTA_DE_CREDITO") return vacio();
    if (!deMas && clase === "NOTA_DE_CREDITO") return vacio();
  }
  const candidatos = await tx.vinculosDeDiferencia.comprobantesCandidatos(empresaId, {
    ...pedido,
    clase,
  });
  const documentos: DocumentoVinculable[] = [];
  for (const c of candidatos) {
    // Un documento ya medido con la otra base no se puede usar con esta diferencia (el servidor lo rechaza con «sin saldo»).
    if (c.baseDeLaCobertura !== null && c.baseDeLaCobertura !== diferencia.baseDeComparacion) {
      continue;
    }
    const capacidad =
      c.capacidad ??
      importeComparable(
        {
          netoGravado: c.netoGravado,
          noGravado: c.noGravado,
          exento: c.exento,
          iva: c.iva,
        },
        diferencia.baseDeComparacion,
      );
    if (capacidad === null) continue;
    const leQueda = capacidad - (c.cubierto ?? 0n);
    if (tope > 0n && leQueda <= 0n) continue;
    documentos.push({
      tipo: "COMPROBANTE",
      comprobanteId: c.comprobanteId,
      clase: c.clase,
      tipoDeComprobante: c.tipo,
      puntoDeVenta: c.puntoDeVenta,
      numero: c.numero,
      fecha: c.fecha,
      leQueda: textoDeImporte(leQueda > 0n ? leQueda : 0n),
    });
  }
  return ok({ diferenciaId: diferencia.id, resolucion: diferencia.resolucion, documentos });
}
