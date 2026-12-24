import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import {
  leerElPedidoDeAnular,
  leerElPedidoDeCrear,
  leerElPedidoDeEditar,
  leerElPedidoDeReemplazar,
  leerElPedidoDeResponder,
} from "./entradas-de-presupuestos";
import type { Web } from "./web";

/**
 * Las pantallas de Presupuestos (P3): lista, alta y edición, y detalle con anular y registrar respuesta. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next.
 * El permiso, el módulo y el alcance de sucursales los decide cada caso de uso y consulta. La sucursal de un alta la pone el servidor. Cualquier error de negocio sale como el genérico «Esta
 * acción no está permitida» (interfaz sobria); los códigos públicos y los motivos del guard pasan sin cambios. Repetir no duplica: el alta lleva la clave que fijó la página y editar, la versión.
 */
export type DependenciasDePresupuestosWeb = Readonly<{
  casosDeUso: () => ReturnType<Web["casosDeUsoDePresupuestos"]>;
  consultas: () => ReturnType<Web["consultasDePresupuestos"]>;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = { codigo: "CATALOGO_ACCION_NO_PERMITIDA" } as const;

export function traducirErrorDePresupuestos(error: unknown): unknown {
  if (error === "ALMACEN_NO_DISPONIBLE") return "PRESUPUESTOS_ADJUNTOS_NO_DISPONIBLES";
  if (typeof error === "string") return Object.hasOwn(CODIGOS_PUBLICOS, error) ? error : GENERICO;
  return error;
}

export const generica = (): Respuesta<never> => ({
  ok: false,
  error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
});

export async function correr<S, D>(
  d: DependenciasDePresupuestosWeb,
  hacer: () => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  try {
    const hecho = await hacer();
    return aRespuesta(
      hecho.ok
        ? hecho
        : errDelRechazo(d.respuesta, "presupuestos", hecho.error, traducirErrorDePresupuestos),
      d.respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const idDe = (s: Readonly<{ presupuesto: Readonly<{ id: string }> }>) => ({
  presupuestoId: s.presupuesto.id,
});

/** La lista de las sucursales de quien mira, con el filtro de estado y la página siguiente. */
export function verLaListaDePresupuestos(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  filtro: Readonly<{ estado?: string; antesDeNumero?: number }>,
) {
  return correr(
    d,
    () => d.consultas().listarPresupuestos(contexto, filtro),
    (filas) =>
      filas.map((p) => ({
        id: p.id,
        numero: p.numero,
        cliente: p.cliente,
        validezHasta: p.validezHasta,
        estado: p.estado,
        vencido: p.vencido,
        total: p.total,
      })),
  );
}

/** Un presupuesto con lo que muestra la ficha y con lo que se precarga para editarlo o reemplazarlo. */
export function verUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  presupuestoId: string,
) {
  return correr(
    d,
    () => d.consultas().verPresupuesto(contexto, { presupuestoId }),
    ({ presupuesto: p, secciones, renglones }) => ({
      id: p.id,
      sucursalId: p.sucursalId,
      numero: p.numero,
      parteId: p.parteId,
      cliente: p.cliente,
      titulo: p.titulo,
      subtitulo: p.subtitulo,
      destinatario: p.destinatario,
      servicioDesde: p.servicioDesde,
      servicioHasta: p.servicioHasta,
      validezHasta: p.validezHasta,
      estado: p.estado,
      vencido: p.vencido,
      confirmarAlAceptar: p.confirmarAlAceptar,
      conPdf: p.enviado,
      total: p.total,
      version: p.version,
      motivoDeRechazo: p.motivoDeRechazo,
      motivoDeAnulacion: p.motivoDeAnulacion,
      secciones: secciones.map((s, i) => ({
        titulo: s.titulo,
        descripcion: s.descripcion,
        renglones: renglones
          .filter((r) => r.seccion === i + 1)
          .map((r) => ({
            fecha: r.fecha,
            descripcion: r.descripcion,
            cantidad: r.cantidad,
            precio: r.precioUnitario,
            descuento: r.descuento,
            alicuota: r.alicuota,
            importe: r.importe,
          })),
      })),
    }),
  );
}

export function crearUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
) {
  const pedido = leerElPedidoDeCrear(crudo);
  // Sin sucursal de trabajo cierra: nunca se asume «todas».
  if (!pedido.ok || sucursalId === "") return Promise.resolve(generica());
  const p = pedido.valor;
  return correr(
    d,
    () =>
      d.casosDeUso().crearPresupuesto(contexto, {
        id: p.claveDeCreacion,
        sucursalId,
        contenido: p.contenido,
      }),
    idDe,
  );
}

export function editarUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leerElPedidoDeEditar(crudo);
  if (!pedido.ok) return Promise.resolve(generica());
  return correr(d, () => d.casosDeUso().editarPresupuesto(contexto, pedido.valor), idDe);
}

/** «Hacer otro que lo reemplaza»: el nuevo nace en la sucursal del anterior. */
export async function reemplazarUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leerElPedidoDeReemplazar(crudo);
  if (!pedido.ok) return generica();
  const p = pedido.valor;
  const anterior = await verUnPresupuesto(d, contexto, p.reemplazaA);
  if (!anterior.ok) return anterior;
  return correr(
    d,
    () =>
      d.casosDeUso().reemplazarPresupuesto(contexto, {
        id: p.claveDeCreacion,
        sucursalId: anterior.dato.sucursalId,
        reemplazaA: p.reemplazaA,
        versionEsperada: p.versionEsperada,
        motivo: p.motivo,
        contenido: p.contenido,
      }),
    idDe,
  );
}

export function anularUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leerElPedidoDeAnular(crudo);
  if (!pedido.ok) return Promise.resolve(generica());
  return correr(d, () => d.casosDeUso().anularPresupuesto(contexto, pedido.valor), idDe);
}

export function responderUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
) {
  const pedido = leerElPedidoDeResponder(crudo);
  if (!pedido.ok) return Promise.resolve(generica());
  return correr(d, () => d.casosDeUso().registrarRespuesta(contexto, pedido.valor), idDe);
}

/** «Firmar y marcar como enviado». El id de la emisión lo pone el servidor, uno por intento. */
export function firmarUnPresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  pedido: Readonly<{ presupuestoId: string; versionEsperada: number; emisionId: string }>,
) {
  return correr(d, () => d.casosDeUso().firmarPresupuesto(contexto, pedido), idDe);
}

/** La orden de compra y el expediente que rigen: la situación y el número que se vio (para que dos personas no se pisen). Sin claves de archivo ni personas. */
export function verLasReferencias(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  presupuestoId: string,
) {
  const enPantalla = (
    r: Readonly<{ situacion: string; numero: number }> | null,
  ): Readonly<{ situacion: "ARCHIVO" | "CONFIRMADA" | "SIN_CARGAR"; version: number }> => ({
    situacion:
      r?.situacion === "ARCHIVO" || r?.situacion === "CONFIRMADA" ? r.situacion : "SIN_CARGAR",
    version: r?.numero ?? 0,
  });
  return correr(
    d,
    () => d.consultas().verReferenciasDePresupuesto(contexto, { presupuestoId }),
    (v) => ({
      ordenDeCompra: enPantalla(v.ordenDeCompra),
      expediente: enPantalla(v.expediente),
    }),
  );
}

/** Adjuntar, confirmar sin archivo o quitar. El id del intento lo fija la página: un doble clic es una sola fila. */
export function registrarUnaReferencia(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  pedido: Readonly<{
    id: string;
    presupuestoId: string;
    clase: string;
    situacion: string;
    versionEsperada: number;
    bytes?: Uint8Array | undefined;
  }>,
) {
  return correr(
    d,
    () => d.casosDeUso().registrarReferenciaDePresupuesto(contexto, pedido),
    () => ({ presupuestoId: pedido.presupuestoId }),
  );
}

/** El enlace de 60 s del archivo que rige. */
export function obtenerElArchivoDeReferencia(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  pedido: Readonly<{ presupuestoId: string; clase: string }>,
) {
  return correr(
    d,
    () => d.consultas().obtenerArchivoDeReferencia(contexto, pedido),
    (x) => x,
  );
}

/** El PDF: el firmado (enlace de 60 s) o el borrador (bytes), según lo que haya. */
export function obtenerElPdfDePresupuesto(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  presupuestoId: string,
) {
  return correr(
    d,
    () => d.consultas().obtenerPdfDePresupuesto(contexto, { presupuestoId }),
    (pdf) => pdf,
  );
}
