import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularUnPresupuesto,
  crearUnPresupuesto,
  editarUnPresupuesto,
  firmarUnPresupuesto,
  registrarUnaReferencia,
  verLasReferencias,
  reemplazarUnPresupuesto,
  responderUnPresupuesto,
  verLaListaDePresupuestos,
  verUnPresupuesto,
  type DependenciasDePresupuestosWeb,
} from "../../../src/composicion/presupuestos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeHoja } from "../ui/patrones/HojaDeAccionConMotivo.cliente";
import {
  rutaDelPresupuesto,
  RUTA_DE_PRESUPUESTOS,
} from "../ui/plantillas/presupuestos/rutas-de-presupuestos";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * El servidor de las pantallas de Presupuestos (P3). La empresa y la persona las pone `conLaEmpresa`; la sucursal de un alta, `sucursalDelPedido` (`""` si ninguna: se cierra, nunca «todas»).
 * El permiso y el módulo los decide cada caso de uso.
 */
const dependencias: DependenciasDePresupuestosWeb = {
  casosDeUso: web.casosDeUsoDePresupuestos,
  consultas: web.consultasDePresupuestos,
  respuesta: dependenciasDeSesion.respuesta,
};

export const nuevaClaveDePresupuesto = (): string => crypto.randomUUID();

export const cargarLaListaDePresupuestos = (
  contexto: ContextoOperativo,
  filtro: Readonly<{ estado?: string; antesDeNumero?: number }>,
) => verLaListaDePresupuestos(dependencias, contexto, filtro);

export const cargarUnPresupuesto = (contexto: ContextoOperativo, id: string) =>
  verUnPresupuesto(dependencias, contexto, id);

/** Los clientes activos para elegir. Una página de la búsqueda de Clientes (100). */
export async function clientesParaElegir(contexto: ContextoOperativo) {
  const pagina = await web.consultasDeClientes().buscarPartes(contexto, {
    rol: "CUSTOMER",
    incluirDesactivadas: false,
    limite: 100,
  });
  return pagina.ok ? pagina.valor.partes.map((p) => ({ id: p.id, nombre: p.nombre })) : [];
}

type Guardado = Respuesta<Readonly<{ presupuestoId: string }>>;

const alGuardar = async (
  hacer: (contexto: ContextoOperativo) => Promise<Guardado>,
): Promise<Guardado> => {
  const respuesta = await conLaEmpresa(hacer);
  if (respuesta.ok) {
    revalidatePath(RUTA_DE_PRESUPUESTOS);
    revalidatePath(rutaDelPresupuesto(respuesta.dato.presupuestoId));
  }
  return respuesta;
};

export const guardarUnPresupuestoNuevo = (pedido: unknown) =>
  alGuardar(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    return crearUnPresupuesto(dependencias, contexto, sucursal.dato.efectiva, pedido);
  });

export const guardarLaEdicion = (pedido: unknown) =>
  alGuardar((contexto) => editarUnPresupuesto(dependencias, contexto, pedido));

export const guardarElReemplazo = (pedido: unknown) =>
  alGuardar((contexto) => reemplazarUnPresupuesto(dependencias, contexto, pedido));

async function comoHoja(
  presupuestoId: string,
  guardado: Promise<Guardado>,
): Promise<ResultadoDeHoja> {
  const respuesta = await guardado;
  return respuesta.ok
    ? { estado: "HECHO", ruta: rutaDelPresupuesto(presupuestoId) }
    : { estado: "ERROR", error: respuesta.error };
}

export const anularDesdeLaHoja = (
  presupuestoId: string,
  versionEsperada: number,
  datos: FormData,
) =>
  comoHoja(
    presupuestoId,
    alGuardar((contexto) =>
      anularUnPresupuesto(dependencias, contexto, {
        presupuestoId,
        versionEsperada,
        motivo: datos.get("motivo"),
      }),
    ),
  );

export const responderDesdeLaHoja = (
  presupuestoId: string,
  versionEsperada: number,
  respuesta: "ACEPTADO" | "RECHAZADO",
  datos: FormData,
  confirmaVencido = false,
) =>
  comoHoja(
    presupuestoId,
    alGuardar((contexto) =>
      responderUnPresupuesto(dependencias, contexto, {
        presupuestoId,
        versionEsperada,
        respuesta,
        motivo: datos.get("motivo") ?? "",
        confirmaVencido,
      }),
    ),
  );

export const firmarDesdeElDetalle = (presupuestoId: string, versionEsperada: number) =>
  comoHoja(
    presupuestoId,
    alGuardar((contexto) =>
      firmarUnPresupuesto(dependencias, contexto, {
        presupuestoId,
        versionEsperada,
        emisionId: crypto.randomUUID(),
      }),
    ),
  );

export const cargarLasReferencias = (contexto: ContextoOperativo, id: string) =>
  verLasReferencias(dependencias, contexto, id);

/** Lo que la página deja fijado en cada botón de orden de compra y expediente. */
export type PedidoDeReferenciaFijado = Readonly<{
  id: string;
  presupuestoId: string;
  clase: "ORDEN_DE_COMPRA" | "EXPEDIENTE";
  situacion: "ARCHIVO" | "CONFIRMADA" | "SIN_CARGAR";
  versionEsperada: number;
}>;

export async function registrarReferenciaDesdeElDetalle(
  fijado: PedidoDeReferenciaFijado,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  const archivo = datos.get("archivo");
  const bytes =
    fijado.situacion === "ARCHIVO" && archivo instanceof File
      ? new Uint8Array(await archivo.arrayBuffer())
      : undefined;
  const respuesta = await conLaEmpresa((contexto) =>
    registrarUnaReferencia(dependencias, contexto, { ...fijado, bytes }),
  );
  if (!respuesta.ok) return { estado: "ERROR", error: respuesta.error };
  const ruta = rutaDelPresupuesto(fijado.presupuestoId);
  revalidatePath(ruta);
  return { estado: "HECHO", ruta };
}
