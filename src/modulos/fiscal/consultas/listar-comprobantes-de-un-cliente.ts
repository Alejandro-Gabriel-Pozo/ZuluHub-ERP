import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import { sucursalesEnAlcance, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { DependenciasDeConsultasDeFacturacion } from "./contrato";
import { claveDePagina, criteriosDeListado, type ErrorDeCriterios } from "./criterios-de-listado";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import { resumenDe, type ResumenDeComprobante } from "./vistas";

/** Un uuid en cualquier caja: la parte es un id de la empresa, no texto libre. */
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EntradaDeListarComprobantesDeUnCliente = Readonly<{
  /** La parte (cliente) cuyos comprobantes se piden. */
  clienteId: string;
  limite?: number;
  /** La clave que devolvió la página anterior (`siguiente`). */
  despuesDe?: string;
}>;

export type ErrorAlListarComprobantesDeUnCliente =
  | MotivoDeRechazo
  | ErrorDeAlcance
  | "CLIENTE_INVALIDO"
  | ErrorDeLaPagina
  | ErrorDePersistencia;

/** Los dos únicos criterios que este pedido lleva: el tope de la página y su clave. */
type ErrorDeLaPagina = Extract<ErrorDeCriterios, "LIMITE_INVALIDO" | "CLAVE_DE_PAGINA_INVALIDA">;

/** Una fila de la lista de un cliente: el resumen del listado por sucursal más la sucursal en la que se emitió. */
export type ResumenDeComprobanteDeUnCliente = ResumenDeComprobante &
  Readonly<{ sucursal: Readonly<{ id: SucursalId; nombre: string }> }>;

export type PaginaDeComprobantesDeUnCliente = Readonly<{
  items: readonly ResumenDeComprobanteDeUnCliente[];
  /** La clave para pedir la página que sigue (`despuesDe`); `null` en la última. */
  siguiente: string | null;
}>;

/**
 * Los comprobantes de UN cliente (la parte que figura como receptor, `receptor_parte_id`) en todas las sucursales que la persona ve, los más
 * nuevos primero. Pide `comprobantes.ver` al guard dentro de su transacción (`read committed`, solo lectura) y recién después mira el pedido.
 *
 * Las sucursales las resuelve el SERVIDOR: las de la empresa que el alcance del actor deja ver (abiertas y cerradas, para el historial). El
 * navegador no manda ninguna, y una persona sin ninguna en su alcance recibe `SUCURSAL_FUERA_DE_ALCANCE` sin que se lea un solo comprobante:
 * nunca se interpreta «ninguna» como «todas». Los `DESCARTADO` no se listan. Un cliente de otra empresa, o uno sin comprobantes, da una
 * lista vacía sin distinguir cuál de los dos (la lectura filtra por empresa aunque la RLS ya lo imponga). Se pagina por la clave del
 * listado por sucursal `(creado_en, id)`, sin `OFFSET`; cada fila trae su `acreditacion` con UNA consulta para toda la página.
 *
 * Límite que NO cubre: un comprobante emitido sin elegir al cliente del directorio (receptor tipeado) no guarda la parte y no aparece.
 */
export function armarListarComprobantesDeUnCliente({
  transacciones,
  reglas,
}: DependenciasDeConsultasDeFacturacion) {
  return async function listarComprobantesDeUnCliente(
    contexto: ContextoOperativo,
    entrada: EntradaDeListarComprobantesDeUnCliente,
  ): Promise<Resultado<PaginaDeComprobantesDeUnCliente, ErrorAlListarComprobantesDeUnCliente>> {
    return transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (
        tx,
      ): Promise<
        Resultado<
          PaginaDeComprobantesDeUnCliente,
          MotivoDeRechazo | ErrorDeAlcance | "CLIENTE_INVALIDO" | ErrorDeLaPagina
        >
      > => {
        const permiso = await exigirAccion(
          reglas,
          DECLARACIONES_DE_CONSULTAS.listarComprobantesDeUnCliente.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        if (typeof entrada.clienteId !== "string" || !ES_UUID.test(entrada.clienteId)) {
          return err("CLIENTE_INVALIDO");
        }
        // El límite y la clave se validan con las mismas reglas del listado por sucursal (una sola fuente).
        const criterios = criteriosDeListado({
          ...(entrada.limite === undefined ? {} : { limite: entrada.limite }),
          ...(entrada.despuesDe === undefined ? {} : { despuesDe: entrada.despuesDe }),
        });
        if (!criterios.ok) {
          // Con solo `limite` y `despuesDe` en el pedido, no hay otro criterio que pueda fallar.
          return err(
            criterios.error === "CLAVE_DE_PAGINA_INVALIDA"
              ? "CLAVE_DE_PAGINA_INVALIDA"
              : "LIMITE_INVALIDO",
          );
        }
        const alcance = await tx.autorizacion.sucursalesDelActor(contexto, {
          incluirDesactivadas: true,
        });
        const todas = await tx.sucursales.listar(contexto.empresaId);
        const visibles = sucursalesEnAlcance(alcance, todas);
        if (visibles.length === 0) return err("SUCURSAL_FUERA_DE_ALCANCE");
        const pagina = await tx.lecturas.listarDeUnCliente(contexto.empresaId, {
          parteId: entrada.clienteId.toLowerCase(),
          sucursalIds: visibles.map((s) => s.id),
          despuesDe: criterios.valor.despuesDe,
          limite: criterios.valor.limite,
        });
        // Las notas de TODA la página en una sola consulta (sin una por fila): de ellas sale la acreditación de cada una.
        const notas = await tx.lecturas.notasQueCitanA(
          contexto.empresaId,
          pagina.filas.map((f) => f.id),
        );
        const ultima = pagina.filas.at(-1);
        const nombres = new Map(visibles.map((s) => [s.id, s.nombre] as const));
        return ok({
          items: pagina.filas.map((f) => ({
            ...resumenDe(f, notas.get(f.id) ?? []),
            // La sucursal sale de las visibles: la lectura solo devuelve filas de ellas.
            sucursal: { id: f.sucursalId, nombre: nombres.get(f.sucursalId) ?? "" },
          })),
          siguiente: pagina.hayMas && ultima !== undefined ? claveDePagina(ultima) : null,
        });
      },
    );
  };
}
