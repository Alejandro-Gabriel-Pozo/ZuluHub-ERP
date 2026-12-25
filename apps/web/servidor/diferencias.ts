import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cambiarLoPedido,
  fichaDeLaDiferencia,
  listarLasDiferencias,
  PIDEN_UN_DOCUMENTO,
  resolverLaDiferencia,
  vincularElDocumento,
  type DependenciasDeDiferenciasWeb,
  type FichaDeDiferencia,
  type ListaDeDiferenciasParaLaPantalla,
} from "../../../src/composicion/diferencias-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeResolver } from "../ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente";
import { RUTA_DE_DIFERENCIAS, rutaDeLaDiferencia } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/** «Diferencias de compra»: fina (ADR-015). La empresa y quién actúa salen de la SESIÓN; la diferencia se liga con `.bind`; permiso, alcance y repetición los decide el servidor. Leer NO escribe. */
const dependencias: DependenciasDeDiferenciasWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLasDiferencias(
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<ListaDeDiferenciasParaLaPantalla>> {
  return listarLasDiferencias(dependencias, contexto, parametros);
}

/** Si se ofrece «Resolver». Solo ayuda para mostrar. */
export async function puedeResolverDiferencias(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("diferencias_de_compra.resolver");
}

export async function resolverLaDiferenciaDesdeLaLista(
  diferenciaId: string,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  const r = await conLaEmpresa((contexto) =>
    resolverLaDiferencia(dependencias, contexto, {
      diferenciaId,
      resolucion: textoDe(datos, "resolucion"),
      motivo: textoDe(datos, "motivo"),
    }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: RUTA_DE_DIFERENCIAS }
    : { estado: "ERROR", error: r.error };
}

export function cargarLaDiferencia(
  contexto: ContextoOperativo,
  diferenciaId: string,
): Promise<Respuesta<FichaDeDiferencia>> {
  return fichaDeLaDiferencia(dependencias, contexto, diferenciaId);
}

/** Si cubrió todo vuelve a la lista; si no, a la misma diferencia para ver lo que falta. */
export async function vincularDesdeLaDiferencia(
  diferenciaId: string,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  const r = await conLaEmpresa((contexto) =>
    vincularElDocumento(dependencias, contexto, {
      clave: textoDe(datos, "clave"),
      diferenciaId,
      documento: textoDe(datos, "documento"),
    }),
  );
  if (!r.ok) return { estado: "ERROR", error: r.error };
  return {
    estado: "HECHO",
    ruta: r.dato.resuelta ? RUTA_DE_DIFERENCIAS : rutaDeLaDiferencia(diferenciaId),
  };
}

export async function cambiarLoPedidoDesdeLaLista(
  diferenciaId: string,
  datos: FormData,
): Promise<ResultadoDeResolver> {
  const r = await conLaEmpresa((contexto) =>
    cambiarLoPedido(dependencias, contexto, {
      diferenciaId,
      resolucion: textoDe(datos, "resolucion"),
      motivo: textoDe(datos, "motivo"),
    }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: `${RUTA_DE_DIFERENCIAS}?estado=ESPERANDO_DOCUMENTO` }
    : { estado: "ERROR", error: r.error };
}

export { PIDEN_UN_DOCUMENTO };
