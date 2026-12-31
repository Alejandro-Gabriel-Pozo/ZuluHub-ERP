import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  CLAVES_DE_INTERRUPTOR,
  esInterruptorDelNegocio,
  INTERRUPTORES_DEL_NEGOCIO,
  type ClaveDeInterruptor,
} from "../../../src/capacidades/planes/interruptores-del-negocio";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  cambiarUnaFuncion,
  verLaConfiguracion,
  type DependenciasDeConfiguracionWeb,
} from "../../../src/composicion/configuracion-web";
import { RUTA_DE_LA_CONFIGURACION } from "../ui/plantillas/configuracion/rutas-de-configuracion";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta, permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Configuración». La empresa y la persona las pone `conLaEmpresa`; del navegador viene qué función y cómo se la quiere. */
const dependencias: DependenciasDeConfiguracionWeb = {
  configuracion: web.configuracionDeLaEmpresa,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Qué permiso pedir cuando no se tiene (DEC-PAN-138): el de la tarjeta que se quiso cambiar; al entrar, el de la primera opción de un módulo que la empresa usa. */
const nombrandoElPermiso = async <T>(
  contexto: ContextoOperativo,
  hecho: Respuesta<T>,
  claves: readonly ClaveDeInterruptor[],
): Promise<Respuesta<T>> =>
  hecho.ok
    ? hecho
    : {
        ok: false,
        error: await errorConElPermisoQueFalta(
          contexto,
          hecho.error,
          claves.map((clave) => INTERRUPTORES_DEL_NEGOCIO[clave].accion),
        ),
      };

/** Las opciones de los módulos que la empresa tiene: solo su permiso tiene sentido pedir. Sin poder leerlo, ninguno (sale el genérico). */
async function opcionesDeSusModulos(
  contexto: ContextoOperativo,
): Promise<readonly ClaveDeInterruptor[]> {
  const activos = (await permisosDeLaPersona(contexto))?.modulos.activos ?? [];
  return CLAVES_DE_INTERRUPTOR.filter((clave) =>
    activos.includes(INTERRUPTORES_DEL_NEGOCIO[clave].modulo),
  );
}

export async function cargarLaConfiguracion(contexto: ContextoOperativo) {
  const leida = await verLaConfiguracion(dependencias, contexto);
  return nombrandoElPermiso(contexto, leida, leida.ok ? [] : await opcionesDeSusModulos(contexto));
}

export function cambiarLaFuncion(pedido: unknown) {
  return conLaEmpresa(async (contexto): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> => {
    const hecho = await cambiarUnaFuncion(dependencias, contexto, pedido);
    // Con éxito o sin él, la pantalla muestra cómo quedó.
    revalidatePath(RUTA_DE_LA_CONFIGURACION);
    const clave = (pedido as { clave?: unknown } | null | undefined)?.clave;
    return nombrandoElPermiso(
      contexto,
      hecho,
      typeof clave === "string" && esInterruptorDelNegocio(clave) ? [clave] : [],
    );
  });
}
