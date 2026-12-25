import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cargarLasTolerancias,
  guardarLasTolerancias,
  type DependenciasDeToleranciasWeb,
  type ToleranciasParaLaPantalla,
} from "../../../src/composicion/tolerancias-de-compras-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeGuardar } from "../ui/plantillas/compras/diferencias/FormularioDeTolerancias.cliente";
import { RUTA_DE_TOLERANCIAS } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/** Las tolerancias de compras: fina (ADR-015). La empresa y quién actúa salen de la SESIÓN; permiso, nivel y versión los decide el servidor. Leer NO escribe. */
const dependencias: DependenciasDeToleranciasWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarTolerancias(
  contexto: ContextoOperativo,
): Promise<Respuesta<ToleranciasParaLaPantalla>> {
  return cargarLasTolerancias(dependencias, contexto);
}

/** Si se ofrecen el enlace y el formulario. Solo ayuda para mostrar. */
export async function puedeConfigurarTolerancias(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("compras.configurar_tolerancias");
}

export async function guardarToleranciasDesdeSuPantalla(
  datos: FormData,
): Promise<ResultadoDeGuardar> {
  const r = await conLaEmpresa((contexto) =>
    guardarLasTolerancias(dependencias, contexto, {
      version: textoDe(datos, "version"),
      cantidad: textoDe(datos, "cantidad"),
      precio: textoDe(datos, "precio"),
      importe: textoDe(datos, "importe"),
      recepcion: textoDe(datos, "recepcion"),
    }),
  );
  return r.ok
    ? { estado: "HECHO", ruta: RUTA_DE_TOLERANCIAS }
    : { estado: "ERROR", error: r.error };
}
