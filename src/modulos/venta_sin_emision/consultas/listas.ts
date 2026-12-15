import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { DependenciasDeVentaSinEmision, TxDeVentaSinEmision } from "../casos-de-uso/contrato";
import type { ErrorDeVentaSinEmision } from "../casos-de-uso/errores";
import type { Concepto } from "../persistencia/repositorio-de-conceptos";
import type { NumeroInicial, PuntoDeVentaExterno } from "../persistencia/repositorio-de-puntos";

type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type PuntoParaLaLista = Readonly<{
  punto: PuntoDeVentaExterno;
  numerosIniciales: readonly NumeroInicial[];
}>;
export type EmisorParaElegir = Readonly<{
  id: string;
  cuit: string;
  esPrincipal: boolean;
  activo: boolean;
}>;
export type EntradaDeLista = Readonly<{ incluirDesactivados?: boolean | undefined }>;

/** El pedido de una lista: `incluirDesactivados` solo puede ser un booleano; cualquier otra cosa se rechaza. */
function incluir(entrada: EntradaDeLista): Resultado<boolean, "FILTRO_INVALIDO"> {
  const valor = entrada.incluirDesactivados;
  if (valor === undefined) return ok(false);
  return typeof valor === "boolean" ? ok(valor) : err("FILTRO_INVALIDO");
}

/**
 * Lo previo de una lectura de lista: el guard con la acción dada, que la empresa opere y el alcance de sucursales de quien mira (`null` = todas las de la empresa). Cierra por defecto.
 */
async function entrar(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeVentaSinEmision,
  accion:
    | "ventas_cargadas.ver"
    | "ventas_cargadas.administrar_puntos_de_venta"
    | "ventas_cargadas.importar",
): Promise<R<readonly string[] | null>> {
  const permiso = await exigirAccion(dependencias.reglas, accion, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return ok(alcance === "TODAS" ? null : alcance.map(String));
}

/**
 * Las listas de las pantallas de configuración de «Comprobantes de venta cargados» (CVC-3a): los puntos de venta externos (con su número inicial por tipo, solo los de las sucursales del alcance), los conceptos (de toda
 * la empresa) y los emisores para elegir en el alta. Solo lectura. Los desactivados se ven si se piden (no se borran). Mirar puntos y conceptos es de los tres roles (`ventas_cargadas.ver`); los emisores, de quien da de
 * alta puntos. Los números iniciales se leen de a un punto: la empresa tiene unos pocos.
 */
export function armarListas(dependencias: DependenciasDeVentaSinEmision) {
  return {
    listarPuntosDeVentaExternos: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLista = {},
    ): Promise<R<readonly PuntoParaLaLista[]>> => {
      const desactivados = incluir(entrada);
      if (!desactivados.ok) return desactivados;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias, "ventas_cargadas.ver");
        if (!alcance.ok) return alcance;
        const puntos = (
          await tx.puntosExternos.listar(contexto.empresaId, desactivados.valor)
        ).filter((p) => alcance.valor === null || alcance.valor.includes(p.sucursalId));
        const salida: PuntoParaLaLista[] = [];
        for (const punto of puntos) {
          salida.push({
            punto,
            numerosIniciales: await tx.puntosExternos.numerosIniciales(
              contexto.empresaId,
              punto.id,
            ),
          });
        }
        return ok(salida);
      });
    },

    listarConceptosDeVentaCargada: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLista = {},
    ): Promise<R<readonly Concepto[]>> => {
      const desactivados = incluir(entrada);
      if (!desactivados.ok) return desactivados;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias, "ventas_cargadas.ver");
        if (!alcance.ok) return alcance;
        return ok(await tx.conceptosDeVentaCargada.listar(contexto.empresaId, desactivados.valor));
      });
    },

    emisoresParaElegir: async (
      contexto: ContextoOperativo,
    ): Promise<R<readonly EmisorParaElegir[]>> =>
      dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(
          tx,
          contexto,
          dependencias,
          "ventas_cargadas.administrar_puntos_de_venta",
        );
        if (!alcance.ok) return alcance;
        return ok(
          (await tx.emisoresDeLaEmpresa.listar(contexto.empresaId)).filter((e) => e.activo),
        );
      }),

    /** Los CUIT de los emisores activos de la empresa, para leer el archivo de ARCA que se sube (el título del Excel dice de qué CUIT es): solo quien importa. */
    cuitsParaImportar: async (contexto: ContextoOperativo): Promise<R<readonly string[]>> =>
      dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias, "ventas_cargadas.importar");
        if (!alcance.ok) return alcance;
        return ok(
          (await tx.emisoresDeLaEmpresa.listar(contexto.empresaId))
            // Un emisor sin CUIT cargado no sirve para reconocer un archivo: no se supone ninguno (cierra).
            .filter((e) => e.activo && typeof e.cuit === "string" && e.cuit !== "")
            .map((e) => e.cuit),
        );
      }),
  };
}
