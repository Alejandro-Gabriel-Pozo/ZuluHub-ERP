import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  Concepto,
  EmisorParaElegir,
  PuntoParaLaLista,
} from "../modulos/venta_sin_emision/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAltaDePunto,
  entradaDeCambiarEstadoDePunto,
  entradaDeCorregirNumeroInicial,
  entradaDeCrearConcepto,
  entradaDeDesactivarConcepto,
  entradaDeLista,
} from "./entradas-de-venta-sin-emision";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { Web } from "./web";

/**
 * Las pantallas de configuración de «Comprobantes de venta cargados» (CVC-3a): los puntos de venta externos y los conceptos. Leer NO escribe y las listas traen también los desactivados si se piden (no se borran).
 * La empresa y quién actúa salen de la sesión; el permiso, el alcance de sucursales, la versión y la clave los decide el servidor dentro de su transacción (`ventas_cargadas.administrar_puntos_de_venta` y
 * `ventas_cargadas.administrar_conceptos`: gerente y administrador; mirar es de los tres). Del punto y del concepto solo salen lo que la pantalla muestra (nunca quién lo creó ni la clave de idempotencia).
 *  - **Crear** lleva la clave que fija la página al abrirse: repetir el mismo pedido no duplica y devuelve lo ya creado (`yaExistia`, que no es un error).
 *  - **Desactivar, reactivar y corregir** son idempotentes por estado (`yaEstaba`): repetirlos devuelve lo vigente sin escribir ni auditar de nuevo.
 */

export type DependenciasDeVentaSinEmisionWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeVentaSinEmision"]>,
    | "altaDePuntoDeVentaExterno"
    | "desactivarPuntoDeVentaExterno"
    | "reactivarPuntoDeVentaExterno"
    | "corregirNumeroInicialDelPunto"
    | "crearConceptoDeVentaCargada"
    | "desactivarConceptoDeVentaCargada"
    | "cargarComprobante"
    | "anularComprobante"
    | "corregirComprobante"
    | "previsualizarImportacion"
    | "confirmarUnLoteDeImportacion"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeVentaSinEmision"]>,
    | "listarPuntosDeVentaExternos"
    | "listarConceptosDeVentaCargada"
    | "emisoresParaElegir"
    | "cuitsParaImportar"
    | "clienteParaCargar"
    | "detalleDelComprobanteCargado"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type NumeroInicialParaLaPantalla = Readonly<{ tipo: string; numero: number }>;
export type PuntoParaLaPantalla = Readonly<{
  id: string;
  numero: number;
  emisorId: string;
  sucursalId: string;
  activo: boolean;
  /** La versión que se vio: vuelve con «Desactivar» y «Reactivar» para detectar que otra persona lo cambió antes. */
  version: number;
  numerosIniciales: readonly NumeroInicialParaLaPantalla[];
}>;
export type ConceptoParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  alicuotaPorDefecto: string;
  activo: boolean;
  version: number;
}>;

const aPunto = (p: PuntoParaLaLista): PuntoParaLaPantalla => ({
  id: p.punto.id,
  numero: p.punto.numero,
  emisorId: p.punto.emisorId,
  sucursalId: p.punto.sucursalId,
  activo: p.punto.estado === "ACTIVO",
  version: p.punto.version,
  numerosIniciales: p.numerosIniciales.map((n) => ({ tipo: n.tipo, numero: n.numero })),
});
const aConcepto = (c: Concepto): ConceptoParaLaPantalla => ({
  id: c.id,
  nombre: c.nombre,
  alicuotaPorDefecto: c.alicuotaPorDefecto,
  activo: c.activo,
  version: c.version,
});

export function leerLosPuntosDeVentaExternos(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown = {},
): Promise<Respuesta<readonly PuntoParaLaPantalla[]>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeLista,
    (entrada) => d.consultas().listarPuntosDeVentaExternos(contexto, entrada),
    (puntos) => puntos.map(aPunto),
  );
}

export function leerLosConceptosDeVentaCargada(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown = {},
): Promise<Respuesta<readonly ConceptoParaLaPantalla[]>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeLista,
    (entrada) => d.consultas().listarConceptosDeVentaCargada(contexto, entrada),
    (conceptos) => conceptos.map(aConcepto),
  );
}

/** Los emisores activos de la empresa para elegir en el alta de un punto (solo quien administra los puntos). */
export function leerLosEmisoresParaElegir(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly EmisorParaElegir[]>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().emisoresParaElegir(contexto),
    (emisores) => emisores,
  );
}

export function darDeAltaElPuntoDeVentaExterno(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PuntoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeAltaDePunto,
    (entrada) => d.casosDeUso().altaDePuntoDeVentaExterno(contexto, entrada),
    (salida) => aPunto({ punto: salida.punto, numerosIniciales: salida.numerosIniciales }),
  );
}

export function desactivarElPuntoDeVentaExterno(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PuntoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCambiarEstadoDePunto,
    (entrada) => d.casosDeUso().desactivarPuntoDeVentaExterno(contexto, entrada),
    (salida) => aPunto({ punto: salida.punto, numerosIniciales: [] }),
  );
}

export function reactivarElPuntoDeVentaExterno(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<PuntoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCambiarEstadoDePunto,
    (entrada) => d.casosDeUso().reactivarPuntoDeVentaExterno(contexto, entrada),
    (salida) => aPunto({ punto: salida.punto, numerosIniciales: [] }),
  );
}

export function corregirElNumeroInicialDelPunto(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<NumeroInicialParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCorregirNumeroInicial,
    (entrada) => d.casosDeUso().corregirNumeroInicialDelPunto(contexto, entrada),
    (salida) => ({ tipo: salida.inicial.tipo, numero: salida.inicial.numero }),
  );
}

export function crearElConceptoDeVentaCargada(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ConceptoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCrearConcepto,
    (entrada) => d.casosDeUso().crearConceptoDeVentaCargada(contexto, entrada),
    (salida) => aConcepto(salida.concepto),
  );
}

export function desactivarElConceptoDeVentaCargada(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ConceptoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeDesactivarConcepto,
    (entrada) => d.casosDeUso().desactivarConceptoDeVentaCargada(contexto, entrada),
    (salida) => aConcepto(salida.concepto),
  );
}
