import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DiferenciaDeLista } from "../modulos/compras/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, texto } from "./entradas-de-facturacion";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Diferencias de compra»: la lista (por defecto las abiertas) y «Resolver». Ver pide `diferencias_de_compra.ver` y resolver `diferencias_de_compra.resolver`; los decide el servidor, con el alcance de sucursal de la
 * factura. La dirección solo aporta el estado y el cursor. Qué resolución y qué motivo valen lo decide el dominio. Resolver dos veces lo mismo devuelve `yaEstaba`. Chequeo: `test/integracion/compras-diferencias-web.test.ts`.
 */
export const ESTADOS_DE_LA_LISTA = [
  "ABIERTA",
  "ESPERANDO_DOCUMENTO",
  "RESUELTA",
  "ANULADA",
] as const;
export type EstadoDeLaLista = (typeof ESTADOS_DE_LA_LISTA)[number];

export type DependenciasDeDiferenciasWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "resolverDiferencia">;
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "listarDiferencias">;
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
  >
>;

export type ListaDeDiferenciasParaLaPantalla = Readonly<{
  estado: EstadoDeLaLista;
  diferencias: readonly DiferenciaParaLaLista[];
  siguiente: string | null;
}>;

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
      diferencias: pagina.filas.map((f) => ({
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
      })),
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
