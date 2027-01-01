import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  RESOLUCIONES_CON_DOCUMENTO,
  type DiferenciaDeLista,
  type DocumentoVinculable,
} from "../modulos/compras/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Diferencias de compra»: la lista (por defecto las abiertas), «Resolver», y para las que esperan un documento «Vincular documento» y «Cambiar lo pedido» (guard `diferencias_de_compra.resolver`). Ver pide `diferencias_de_compra.ver` y resolver `diferencias_de_compra.resolver`; los decide el servidor, con el alcance de sucursal de la
 * factura. La dirección solo aporta el estado y el cursor. Qué resolución y qué motivo valen lo decide el dominio. Resolver dos veces lo mismo devuelve `yaEstaba`. Vincular lleva la clave de la hoja y el importe lo calcula el servidor. Chequeo: `test/integracion/compras-diferencias-web.test.ts`.
 */
/** Las resoluciones que piden un documento (la regla es del dominio): lo que ofrece «Cambiar lo pedido». */
export const PIDEN_UN_DOCUMENTO: readonly string[] = RESOLUCIONES_CON_DOCUMENTO;

export const ESTADOS_DE_LA_LISTA = [
  "ABIERTA",
  "ESPERANDO_DOCUMENTO",
  "RESUELTA",
  "ANULADA",
] as const;
export type EstadoDeLaLista = (typeof ESTADOS_DE_LA_LISTA)[number];

export type DependenciasDeDiferenciasWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "resolverDiferencia" | "vincularDocumentoDeDiferencia" | "cambiarLoPedidoDeUnaDiferencia"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarDiferencias" | "listarDocumentosVinculables"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type DiferenciaParaLaLista = Readonly<
  Pick<
    DiferenciaDeLista,
    | "diferenciaId"
    | "comprobanteId"
    | "tipo"
    | "estado"
    | "resolucion"
    | "motivo"
    | "proveedorNombre"
    | "tipoDeFactura"
    | "puntoDeVentaDeFactura"
    | "numeroDeFactura"
    | "descripcionDeLaLinea"
    | "unidadDeLaLinea"
    | "cantidadDeDiferencia"
    | "importeDeDiferencia"
    | "precioFacturado"
    | "precioDeReferencia"
    | "origenDelPrecioDeReferencia"
    | "cubierto"
    | "falta"
  >
>;

export type ListaDeDiferenciasParaLaPantalla = Readonly<{
  estado: EstadoDeLaLista;
  diferencias: readonly DiferenciaParaLaLista[];
  siguiente: string | null;
}>;

const paraLaLista = (f: DiferenciaDeLista): DiferenciaParaLaLista => ({
  diferenciaId: f.diferenciaId,
  comprobanteId: f.comprobanteId,
  tipo: f.tipo,
  estado: f.estado,
  resolucion: f.resolucion,
  motivo: f.motivo,
  proveedorNombre: f.proveedorNombre,
  tipoDeFactura: f.tipoDeFactura,
  puntoDeVentaDeFactura: f.puntoDeVentaDeFactura,
  numeroDeFactura: f.numeroDeFactura,
  descripcionDeLaLinea: f.descripcionDeLaLinea,
  unidadDeLaLinea: f.unidadDeLaLinea,
  cantidadDeDiferencia: f.cantidadDeDiferencia,
  importeDeDiferencia: f.importeDeDiferencia,
  precioFacturado: f.precioFacturado,
  precioDeReferencia: f.precioDeReferencia,
  origenDelPrecioDeReferencia: f.origenDelPrecioDeReferencia,
  cubierto: f.cubierto,
  falta: f.falta,
});

const filtro = z.object({
  estado: z.enum(ESTADOS_DE_LA_LISTA).default("ABIERTA"),
  despues: texto.optional(),
});

export function listarLasDiferencias(
  d: DependenciasDeDiferenciasWeb,
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<ListaDeDiferenciasParaLaPantalla>> {
  let estado: EstadoDeLaLista = "ABIERTA";
  return accionDeCompras(
    d.respuesta,
    parametros,
    (crudo) => leer(filtro, crudo),
    (entrada) => {
      estado = entrada.estado;
      return d
        .consultas()
        .listarDiferencias(contexto, { estado: entrada.estado, despuesDe: entrada.despues });
    },
    (pagina) => ({
      estado,
      siguiente: pagina.siguiente,
      diferencias: pagina.filas.map(paraLaLista),
    }),
  );
}

const forma = z.strictObject({
  diferenciaId: identificador,
  resolucion: texto,
  motivo: texto,
});

export function resolverLaDiferencia(
  d: DependenciasDeDiferenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    (entrada) => d.casosDeUso().resolverDiferencia(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaEstaba }),
  );
}

export type FichaDeDiferencia = Readonly<{
  diferencia: DiferenciaParaLaLista;
  /** Lo que se puede vincular hoy (vacío si no espera un documento). Solo una ayuda: la verdad la dice la base al vincular. */
  documentos: readonly DocumentoVinculable[];
}>;

const soloId = z.strictObject({ diferenciaId: identificador });

/** Una diferencia con sus documentos candidatos. Una que no existe, es de otra empresa o está fuera del alcance sale como el genérico. */
export function fichaDeLaDiferencia(
  d: DependenciasDeDiferenciasWeb,
  contexto: ContextoOperativo,
  diferenciaId: string,
): Promise<Respuesta<FichaDeDiferencia>> {
  return accionDeCompras(
    d.respuesta,
    { diferenciaId },
    (crudo) => leer(soloId, crudo),
    async (entrada) => {
      const pagina = await d.consultas().listarDiferencias(contexto, entrada);
      if (!pagina.ok) return pagina;
      const diferencia = pagina.valor.filas[0];
      if (diferencia === undefined) return err("DIFERENCIA_NO_ENCONTRADA");
      const vinculables = await d.consultas().listarDocumentosVinculables(contexto, entrada);
      if (!vinculables.ok) return vinculables;
      return ok({ diferencia, documentos: vinculables.valor.documentos });
    },
    (ficha) => ({ diferencia: paraLaLista(ficha.diferencia), documentos: ficha.documentos }),
  );
}

const vinculo = z.strictObject({
  clave: identificador,
  diferenciaId: identificador,
  /** `comprobante:<id>` o `devolucion:<id>:<línea>`: lo que eligió la persona. */
  documento: texto,
});

const referenciaDe = (documento: string) => {
  const [tipo, id, linea, ...resto] = documento.split(":");
  if (id === undefined || resto.length > 0) return null;
  if (tipo === "comprobante" && linea === undefined) return { comprobanteId: id };
  if (tipo === "devolucion" && linea !== undefined && /^[1-9][0-9]{0,3}$/.test(linea)) {
    return { devolucionId: id, lineaDeDevolucion: Number(linea) };
  }
  return null;
};

export function vincularElDocumento(
  d: DependenciasDeDiferenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ resuelta: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(vinculo, entrada),
    async (entrada) => {
      const referencia = referenciaDe(entrada.documento);
      if (referencia === null) return err("DOCUMENTO_NO_ENCONTRADO");
      return d.casosDeUso().vincularDocumentoDeDiferencia(contexto, {
        clave: entrada.clave,
        diferenciaId: entrada.diferenciaId,
        ...referencia,
      });
    },
    (salida) => ({ resuelta: salida.resuelta }),
  );
}

export function cambiarLoPedido(
  d: DependenciasDeDiferenciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    (entrada) => d.casosDeUso().cambiarLoPedidoDeUnaDiferencia(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaEstaba }),
  );
}
