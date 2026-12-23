import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { topeDeLaDiferencia } from "../dominio/cobertura-de-diferencias";
import { textoDeImporte } from "../dominio/decimal";
import { ESTADOS_SIN_RESOLVER, SIN_TOLERANCIAS, type Tolerancias } from "../dominio/diferencias";
import { esUuid } from "../dominio/identificadores";
import { claveDeDatosParaMostrar } from "../persistencia/datos-para-mostrar-de-diferencias";
import {
  type DiferenciaGuardada,
  type EstadoDeDiferencia,
  type FiltroDeListaDeDiferencias,
} from "../persistencia/repositorio-de-diferencias";
import type { TxDeConsultasDeCompras } from "./contrato";
import { TAMANO_DE_PAGINA } from "./lectura";

/**
 * Lo que leen las pantallas de las diferencias de la conciliación de tres vías (N4): la lista con su estado y las tolerancias vigentes de la empresa. Todo filtra por la empresa del
 * contexto. Los importes que muestran las diferencias son de dinero: la consulta los entrega a quien tiene `diferencias_de_compra.ver` (gerente y administrador, que también ven costos).
 */

export type EntradaDeListarDiferencias = Readonly<{
  estado?: string | undefined;
  tipo?: string | undefined;
  comprobanteId?: string | undefined;
  /** Una sola diferencia (su pantalla). */
  diferenciaId?: string | undefined;
  /** El `siguiente` de la página anterior. */
  despuesDe?: string | undefined;
}>;

/** Un vínculo de la diferencia con su documento (vivo o deshecho: nada se borra). Los importes en pesos, como texto decimal. */
export type VinculoDeLista = Readonly<{
  vinculoId: string;
  comprobanteId: string | null;
  devolucionId: string | null;
  lineaDeDevolucion: number | null;
  importeCubierto: string;
  cantidadCubierta: string | null;
  vinculadoPor: string;
  vinculadoEn: string;
  deshechoEn: string | null;
  motivoDeDeshecho: "DOCUMENTO_ANULADO" | "DIFERENCIA_ANULADA" | null;
}>;

export type DiferenciaDeLista = Omit<DiferenciaGuardada, "id" | "version"> &
  Readonly<{
    diferenciaId: string;
    /** Para identificarla en pantalla (nunca un código): la razón social y el número de la factura de origen y la línea de la que salió. */
    proveedorNombre: string | null;
    tipoDeFactura: string | null;
    puntoDeVentaDeFactura: number | null;
    numeroDeFactura: number | null;
    descripcionDeLaLinea: string | null;
    unidadDeLaLinea: string | null;
    /** Lo que cubren los documentos vinculados vivos, en pesos. */
    cubierto: string;
    /** Lo que falta cubrir (solo mientras espera un documento; `null` en las demás), en pesos. */
    falta: string | null;
    vinculos: readonly VinculoDeLista[];
  }>;

export type PaginaDeDiferencias = Readonly<{
  filas: readonly DiferenciaDeLista[];
  siguiente: string | null;
}>;

export type ToleranciasVigentes = Readonly<{
  /** 0 si todavía no se fijó ninguna (es la versión que se manda al configurar). */
  version: number;
  tolerancias: Tolerancias;
}>;

type RLectura<S> = Resultado<S, "CURSOR_INVALIDO" | "IDENTIFICADOR_INVALIDO">;

const ESTADOS = ["ABIERTA", "ESPERANDO_DOCUMENTO", "RESUELTA", "ANULADA"] as const;
const TIPOS = [
  "FACTURADO_DISTINTO_DE_LO_RECIBIDO",
  "PRECIO_DISTINTO",
  "FACTURADO_Y_NO_RECIBIDO",
] as const;
const FORMA_DEL_CURSOR_DE_DIFERENCIAS =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-]\d{2}(?::\d{2})?)\|([0-9a-f-]{36})$/;

export async function listarDiferenciasDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeListarDiferencias,
): Promise<RLectura<PaginaDeDiferencias>> {
  if (entrada.estado !== undefined && !(ESTADOS as readonly string[]).includes(entrada.estado)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrada.tipo !== undefined && !(TIPOS as readonly string[]).includes(entrada.tipo)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrada.comprobanteId !== undefined && !esUuid(entrada.comprobanteId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrada.diferenciaId !== undefined && !esUuid(entrada.diferenciaId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  let despuesDe: FiltroDeListaDeDiferencias["despuesDe"] = null;
  if (entrada.despuesDe !== undefined) {
    const partes = FORMA_DEL_CURSOR_DE_DIFERENCIAS.exec(entrada.despuesDe);
    if (partes === null || !esUuid(partes[2] as string)) return err("CURSOR_INVALIDO");
    despuesDe = { registradoTexto: partes[1] as string, id: partes[2] as string };
  }
  // El alcance es el de la FACTURA de origen, como el resto de Compras: con una o algunas sucursales solo se ven las diferencias de las facturas que las tocan; sin lista no se asume «todas».
  const sucursales = await tx.autorizacion.sucursalesDelActor(contexto);
  const filas = await tx.diferenciasDeCompra.listar(contexto.empresaId, {
    estado: (entrada.estado as EstadoDeDiferencia | undefined) ?? null,
    tipo: (entrada.tipo as FiltroDeListaDeDiferencias["tipo"] | undefined) ?? null,
    comprobanteId: entrada.comprobanteId ?? null,
    diferenciaId: entrada.diferenciaId ?? null,
    sucursales,
    personaId: contexto.personaId,
    despuesDe,
    limite: TAMANO_DE_PAGINA + 1,
  });
  const pagina = filas.slice(0, TAMANO_DE_PAGINA);
  const ultima = pagina.at(-1);
  const ids = pagina.map((f) => f.id);
  const cubiertos = await tx.vinculosDeDiferencia.cubiertoPorDiferencia(contexto.empresaId, ids);
  const vinculos = await tx.vinculosDeDiferencia.deLasDiferencias(contexto.empresaId, ids);
  const datos = await tx.diferenciasDeCompra.datosParaMostrar(
    contexto.empresaId,
    pagina.map((f) => ({ comprobanteId: f.comprobanteId, linea: f.lineaDeComprobante })),
  );
  return ok({
    filas: pagina.map((f) => {
      const cubierto = cubiertos.get(f.id) ?? 0n;
      const falta = (topeDeLaDiferencia(f.importeDeDiferencia) ?? 0n) - cubierto;
      const d = datos.get(claveDeDatosParaMostrar(f.comprobanteId, f.lineaDeComprobante));
      return {
        diferenciaId: f.id,
        conciliacionId: f.conciliacionId,
        tipo: f.tipo,
        comprobanteId: f.comprobanteId,
        lineaDeComprobante: f.lineaDeComprobante,
        recepcionId: f.recepcionId,
        lineaDeRecepcion: f.lineaDeRecepcion,
        cantidadDeDiferencia: f.cantidadDeDiferencia,
        importeDeDiferencia: f.importeDeDiferencia,
        precioFacturado: f.precioFacturado,
        precioDeReferencia: f.precioDeReferencia,
        origenDelPrecioDeReferencia: f.origenDelPrecioDeReferencia,
        dentroDeTolerancia: f.dentroDeTolerancia,
        estado: f.estado,
        resolucion: f.resolucion,
        motivo: f.motivo,
        pedidaPor: f.pedidaPor,
        baseDeComparacion: f.baseDeComparacion,
        proveedorNombre: d?.proveedorNombre ?? null,
        tipoDeFactura: d?.tipo ?? null,
        puntoDeVentaDeFactura: d?.puntoDeVenta ?? null,
        numeroDeFactura: d?.numero ?? null,
        descripcionDeLaLinea: d?.descripcionDeLaLinea ?? null,
        unidadDeLaLinea: d?.unidadDeLaLinea ?? null,
        cubierto: textoDeImporte(cubierto),
        falta: f.estado === "ESPERANDO_DOCUMENTO" ? textoDeImporte(falta > 0n ? falta : 0n) : null,
        vinculos: vinculos
          .filter((v) => v.diferenciaId === f.id)
          .map((v) => ({
            vinculoId: v.id,
            comprobanteId: v.referencia.tipo === "COMPROBANTE" ? v.referencia.comprobanteId : null,
            devolucionId: v.referencia.tipo === "DEVOLUCION" ? v.referencia.devolucionId : null,
            lineaDeDevolucion: v.referencia.tipo === "DEVOLUCION" ? v.referencia.linea : null,
            importeCubierto: textoDeImporte(v.importeCubierto),
            cantidadCubierta: v.cantidadCubierta,
            vinculadoPor: v.vinculadoPor,
            vinculadoEn: v.vinculadoEn,
            deshechoEn: v.deshechoEn,
            motivoDeDeshecho: v.motivoDeDeshecho,
          })),
      };
    }),
    siguiente:
      filas.length > TAMANO_DE_PAGINA && ultima !== undefined
        ? `${ultima.registradoTexto}|${ultima.id}`
        : null,
  });
}

/** Las tolerancias vigentes de la empresa; sin ninguna guardada, todas «no definidas» y versión 0. */
export async function obtenerToleranciasDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
): Promise<ToleranciasVigentes> {
  const guardadas = await tx.toleranciasDeCompra.leer(contexto.empresaId);
  return guardadas === null
    ? { version: 0, tolerancias: SIN_TOLERANCIAS }
    : { version: guardadas.version, tolerancias: guardadas.tolerancias };
}

/**
 * De las facturas pedidas, cuáles tienen diferencias sin resolver: es el aviso al pagarlas. Solo devuelve ids de comprobante (sí o no): ni importes ni diferencias, porque lo lee quien paga. Fuera de tres vías no hay aviso.
 * Mismo filtro de empresa y sucursal que `listarDiferenciasDentro`. No escribe ni toca el pago.
 */
export async function comprobantesConDiferenciasSinResolverDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ comprobanteIds: readonly string[] }>,
): Promise<Resultado<readonly string[], "IDENTIFICADOR_INVALIDO">> {
  if (!entrada.comprobanteIds.every(esUuid)) return err("IDENTIFICADOR_INVALIDO");
  const configuracion = await tx.configuracionDeCompras.leer(contexto.empresaId);
  if (configuracion.nivel !== "TRES_VIAS") return ok([]);
  return ok(
    await tx.diferenciasDeCompra.comprobantesConDiferencias(contexto.empresaId, {
      comprobanteIds: entrada.comprobanteIds,
      estados: ESTADOS_SIN_RESOLVER,
      sucursales: await tx.autorizacion.sucursalesDelActor(contexto),
      personaId: contexto.personaId,
    }),
  );
}
