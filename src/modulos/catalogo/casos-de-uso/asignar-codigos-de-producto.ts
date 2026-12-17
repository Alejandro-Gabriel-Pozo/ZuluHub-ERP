import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  loteAdmitido,
  planearCodigos,
  type FilaDeCodigo,
  type ProductoDelLote,
  type ResultadoDeFila,
} from "../dominio/codigos-masivos";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeAsignarCodigosDeProducto = Readonly<{ filas: readonly FilaDeCodigo[] }>;

/** El resultado de cada fila, en el orden en que llegaron. */
export type SalidaDeAsignarCodigosDeProducto = Readonly<{ resultados: readonly ResultadoDeFila[] }>;

/**
 * La asignación masiva de códigos de producto (17/12/2026): completa el código interno de varios productos que NO lo tienen, en UNA transacción. Es la contracara de `editarProducto` para el caso «170 productos sin
 * código» y no reemplaza a la edición a mano.
 *
 *  - **Permiso**: `productos.editar` con alcance sobre toda la empresa, dentro de la transacción (nada viene del navegador; la empresa y la persona las pone el servidor).
 *  - **Concurrencia**: lo primero que hace es tomar el turno de la empresa (`tomarElTurnoDeLosCodigos`, `pg_advisory_xact_lock`) y recién después lee los códigos en uso: dos lotes de la misma empresa se turnan, así «A1»
 *    en uno y «a1» en el otro no pasan juntos el chequeo (el índice único de la base distingue mayúsculas y no los frena). Cada producto del lote se bloquea (`FOR UPDATE`, en orden de id, sin ciclos). La
 *    edición a mano de UN producto no toma ese turno: su único riesgo es chocar con el índice único de la base, que lo rechaza (declarado, riesgo menor).
 *  - **Nunca pisa**: el `UPDATE` lleva `codigo IS NULL`. Un producto con otro código sale `YA_TENIA`; con exactamente el pedido, `GUARDADO` sin escribir.
 *  - **Idempotencia** (`SIN_CAMBIOS`): repetir el mismo lote no escribe ni audita nada y devuelve lo mismo, porque lo pedido ya es lo guardado. No hay clave de lote: el estado de la base es la clave.
 *  - **Atomicidad**: si una escritura falla (la base rechaza un repetido exacto), no queda ninguna del lote. Las filas rechazadas por validación (repetido, inválido, ya tenía) no frenan a las buenas.
 *  - **Auditoría** en la misma transacción, solo de lo que cambió: `PRODUCTO_CODIGO_ASIGNADO` (quién, cuándo, producto, código).
 *  - Lote vacío, de más de `MAXIMO_DE_FILAS_POR_LOTE` filas o con un producto repetido: `LOTE_DE_CODIGOS_INVALIDO`, antes de leer nada.
 */
export function armarAsignarCodigosDeProducto(dependencias: DependenciasDeCatalogo) {
  return async function asignarCodigosDeProducto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAsignarCodigosDeProducto,
  ): Promise<R<SalidaDeAsignarCodigosDeProducto>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAsignarCodigosDeProducto>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["productos.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!loteAdmitido(entrada.filas)) return err("LOTE_DE_CODIGOS_INVALIDO");

        // El turno de la empresa ANTES de leer los códigos en uso.
        await tx.productos.tomarElTurnoDeLosCodigos(empresaId);
        const enUso = await tx.productos.codigosEnUso(empresaId);
        const productos = new Map<string, ProductoDelLote>();
        const ids = entrada.filas
          .map((f) => f.productoId)
          .filter(esUuid)
          .sort();
        for (const id of ids) {
          const p = await tx.productos.bloquear(empresaId, id);
          if (p !== null && p.activo) productos.set(p.id, { id: p.id, codigo: p.codigo });
        }
        const plan = planearCodigos(entrada.filas, productos, enUso);
        for (const fila of plan.porEscribir) {
          // Con el producto bloqueado y sin código, tiene que escribir: que no lo haga es un defecto, no un resultado (la transacción vuelve atrás).
          if (!(await tx.productos.asignarCodigo(empresaId, fila.productoId, fila.codigo))) {
            throw new Error(`no se pudo asignar el código al producto ${fila.productoId}`);
          }
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: contexto.personaId,
            accion: "PRODUCTO_CODIGO_ASIGNADO",
            entidad: "producto",
            entidadId: fila.productoId,
            antes: { codigo: null },
            despues: { codigo: fila.codigo },
          });
        }
        return ok({ resultados: plan.resultados });
      },
    );
    return traducir(resultado);
  };
}
