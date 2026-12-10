import type { ContextoOperativo } from "../../../contexto/contexto";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import {
  calcularDiferenciaObservada,
  ordenarPorValorDelFaltante,
  type ComparacionConElAnterior,
  type PeriodoObservado,
  type RecetaReal,
} from "../dominio/diferencia-observada";
import { esUuid } from "../persistencia/filas";
import { type Lector, type RDeConsulta } from "./comun";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/**
 * EL CONTRATO de la «diferencia observada» (PR-STK-OBS, DEC-STK-022), declarado UNA vez: la pantalla y las pruebas leen estos tipos. Por fila
 * (sucursal, depósito, ingrediente), sin sumar depósitos. `null` es «sin dato suficiente», nunca cero. Cantidades y dinero en texto decimal
 * exacto; el dinero en ARS. No hay ningún campo de causa: el número no dice por qué falta (escenario 3).
 */
export type EntradaDeDiferenciaObservada = Readonly<{
  sucursalId: string;
  /** Solo ese depósito de la sucursal; sin él, cada depósito de la sucursal en su fila. */
  depositoId?: string | undefined;
  /** Fechas de negocio (AAAA-MM-DD) del conteo de CIERRE: entra el período cuyo conteo de cierre cae en el rango. */
  desde: string;
  hasta: string;
}>;

export type MotivoSinDatoSuficiente = "FALTAN_CONTEOS";

export type FilaDeDiferenciaObservada = Readonly<{
  sucursalId: string;
  depositoId: string;
  articuloId: string;
  nombre: string;
  /** La unidad de stock del artículo: todas las cantidades de la fila van en ella. */
  unidadId: string;
  estado: "CON_DATO" | "SIN_DATO_SUFICIENTE";
  motivo: MotivoSinDatoSuficiente | null;
  periodos: readonly PeriodoObservado[];
  /** La comparación del último período con el anterior; `null` hasta 2 períodos. */
  tendencia: ComparacionConElAnterior | null;
  factorObservado: string | null;
  recetaReal: RecetaReal | null;
  /** Lugar en el ranking por valor del faltante del último período (desde 1); `null` si no falta, no tiene valor o no tiene períodos. */
  posicionEnRanking: number | null;
}>;

export type DiferenciaObservada =
  | Readonly<{ estado: "LISTA"; moneda: "ARS"; filas: readonly FilaDeDiferenciaObservada[] }>
  | Readonly<{ estado: "RECHAZADA"; motivo: "DEPOSITO_AJENO" | "ENTRADA_INVALIDA" }>;

export type {
  ComparacionConElAnterior,
  PeriodoObservado,
  RecetaReal,
  SentidoDeTendencia,
} from "../dominio/diferencia-observada";

function entradaValida(entrada: EntradaDeDiferenciaObservada) {
  if (typeof entrada.sucursalId !== "string" || !esUuid(entrada.sucursalId)) return null;
  if (
    entrada.depositoId !== undefined &&
    (typeof entrada.depositoId !== "string" || !esUuid(entrada.depositoId))
  ) {
    return null;
  }
  if (typeof entrada.desde !== "string" || typeof entrada.hasta !== "string") return null;
  const desde = fechaCivilDesdeTexto(entrada.desde);
  const hasta = fechaCivilDesdeTexto(entrada.hasta);
  if (!desde.ok || !hasta.ok || hasta.valor < desde.valor) return null;
  return { desde: desde.valor, hasta: hasta.valor };
}

export function armarConsultaDeDiferenciaObservada(leer: Lector) {
  return {
    /**
     * La pantalla «Diferencias observadas» (Stock): guard `costos.ver` (gerente y administrador) y alcance de sucursales del actor. Una sucursal
     * fuera del alcance da la lista vacía; un depósito que no es de la sucursal pedida se rechaza. SOLO LEE: no guarda ni cambia costo, receta,
     * descuento de stock ni conteos. Una sola sentencia lee el libro y los conteos (lectura consistente); repetirla sin cambios da lo mismo.
     */
    diferenciaObservadaPorIngrediente: (
      contexto: ContextoOperativo,
      entrada: EntradaDeDiferenciaObservada,
    ): Promise<RDeConsulta<DiferenciaObservada>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.diferenciaObservadaPorIngrediente.accion,
        async (tx, alcance): Promise<DiferenciaObservada> => {
          const fechas = entradaValida(entrada);
          if (fechas === null) return { estado: "RECHAZADA", motivo: "ENTRADA_INVALIDA" };
          const sucursalEnAlcance =
            alcance === "TODAS" || alcance.some((s) => s === entrada.sucursalId);
          if (!sucursalEnAlcance) return { estado: "LISTA", moneda: "ARS", filas: [] };
          if (entrada.depositoId !== undefined) {
            const deposito = await tx.depositos.obtener(contexto.empresaId, entrada.depositoId);
            if (deposito === null || deposito.sucursalId !== entrada.sucursalId) {
              return { estado: "RECHAZADA", motivo: "DEPOSITO_AJENO" };
            }
          }
          const leidas = await tx.diferenciasObservadasDeStock.filas(contexto.empresaId, {
            alcance,
            sucursalId: entrada.sucursalId,
            depositoId: entrada.depositoId,
            desde: fechas.desde,
            hasta: fechas.hasta,
          });
          const calculadas = leidas.map((f) => ({
            leida: f,
            calculo: calcularDiferenciaObservada(f.periodos),
          }));
          const { orden, posiciones } = ordenarPorValorDelFaltante(
            calculadas.map(({ leida, calculo }) => {
              const ultimo = calculo.periodos[calculo.periodos.length - 1];
              return {
                nombreClave: leida.nombreClave,
                articuloId: leida.articuloId,
                depositoId: leida.depositoId,
                ultimo:
                  ultimo === undefined ? null : { faltante: ultimo.faltante, valor: ultimo.valor },
              };
            }),
          );
          const filas = orden.flatMap((indice): FilaDeDiferenciaObservada[] => {
            const fila = calculadas[indice];
            if (fila === undefined) return [];
            const { leida, calculo } = fila;
            const conDato = calculo.periodos.length > 0;
            return [
              {
                sucursalId: entrada.sucursalId,
                depositoId: leida.depositoId,
                articuloId: leida.articuloId,
                nombre: leida.nombre,
                unidadId: leida.unidadId,
                estado: conDato ? "CON_DATO" : "SIN_DATO_SUFICIENTE",
                motivo: conDato ? null : "FALTAN_CONTEOS",
                periodos: calculo.periodos,
                tendencia: calculo.tendencia,
                factorObservado: calculo.factorObservado,
                recetaReal: calculo.recetaReal,
                posicionEnRanking: posiciones.get(indice) ?? null,
              },
            ];
          });
          return { estado: "LISTA", moneda: "ARS", filas };
        },
      ),
  };
}
