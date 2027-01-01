import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { FilaDeDiferenciaObservada, PeriodoObservado } from "../modulos/stock/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { sumarDias } from "../primitivas/tiempo/dias";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { accionDeStock } from "./errores-de-stock";
import type { DepositoParaElSelector } from "./existencias-y-libro-web";
import type { Web } from "./web";

/**
 * La pestaña «Diferencias observadas» de stock (PR-STK-OBS; DEC-STK-022 y DEC-STK-023): una LECTURA de lo que faltó o sobró entre conteos, por depósito e ingrediente de la sucursal elegida.
 * No escribe ni audita y repetirla da lo mismo.
 *  - **Solo con `costos.ver`** (gerente y administrador): lo decide la consulta en el servidor; sin el permiso sale el genérico, igual que cualquier otro rechazo.
 *  - **La sucursal la pone el servidor** (nunca el pedido). Sin depósito pedido van TODOS los depósitos de la sucursal, cada uno en su fila y nunca sumados (DEC-STK-022); uno que no es de la
 *    sucursal (o no está activo) sale como el genérico, indistinguible.
 *  - **El período** son dos fechas civiles (`AAAA-MM-DD`) del conteo de cierre. Sin ellas, las últimas 6 semanas hasta hoy en Argentina (nunca la zona del servidor). Una fecha mal formada o
 *    un «hasta» anterior al «desde» es el genérico: nada se adivina.
 *  - **Cantidades y dinero como texto decimal** (ADR-006); el dinero en `ARS`. `null` es «sin dato», nunca cero.
 */

/** Las últimas 6 semanas, hoy incluido (Padre, 10/12/2026): con conteo semanal (lo que dijo el dueño) entran 5 o 6 períodos, los que pide la receta real. */
export const DIAS_DEL_PERIODO_POR_DEFECTO = 42;

export type DependenciasDeDiferenciasWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeStock"]>,
    "diferenciaObservadaPorIngrediente" | "listarDepositos"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type PeriodoParaLaPantalla = Pick<
  PeriodoObservado,
  | "fechaDesde"
  | "fechaHasta"
  | "duracionDias"
  | "intervaloDistinto"
  | "faltante"
  | "faltantePorDia"
  | "porcentaje"
  | "sinConsumoParaComparar"
  | "valor"
  | "recetaCambio"
  | "afectaVariasRecetas"
  | "unicoConDiferencia"
  | "libroCambioDespuesDelConteo"
  | "ajustesManualesNetos"
  | "traspasosNetos"
>;

export type FilaParaLaPantalla = Readonly<{
  depositoId: string;
  /** El nombre del depósito de la fila (la fila es por depósito); `null` si el depósito ya no figura en la lista de la sucursal. */
  deposito: string | null;
  articuloId: string;
  nombre: string;
  unidadId: string;
  sinDatoSuficiente: boolean;
  /** Del más viejo al más nuevo. */
  periodos: readonly PeriodoParaLaPantalla[];
  estable: boolean;
  recetaReal: FilaDeDiferenciaObservada["recetaReal"];
}>;

export type DiferenciasParaLaPantalla = Readonly<{
  depositos: readonly DepositoParaElSelector[];
  /** El depósito filtrado, o `null`: todos los de la sucursal. */
  depositoId: string | null;
  desde: string;
  hasta: string;
  moneda: "ARS";
  filas: readonly FilaParaLaPantalla[];
}>;

const forma = z
  .object({
    depositoId: identificador.optional(),
    desde: z.string().max(10).optional(),
    hasta: z.string().max(10).optional(),
  })
  .strict();

type EntradaDeDiferencias = Readonly<{
  depositoId: string | undefined;
  desde: string | undefined;
  hasta: string | undefined;
}>;

function entradaDeDiferencias(crudo: unknown): Resultado<EntradaDeDiferencias, ErrorDeEntrada> {
  const leida = leer(forma, crudo);
  return leida.ok
    ? ok({ depositoId: leida.valor.depositoId, desde: leida.valor.desde, hasta: leida.valor.hasta })
    : leida;
}

/** El período pedido; sin una de las dos fechas, el de por defecto entero (las dos fechas van juntas: así el formulario no mezcla un lado viejo con uno nuevo). */
function periodo(
  entrada: EntradaDeDiferencias,
  ahora: Date,
): Resultado<Readonly<{ desde: string; hasta: string }>, "IDENTIFICADOR_INVALIDO"> {
  if (entrada.desde !== undefined && entrada.hasta !== undefined) {
    const desde = fechaCivilDesdeTexto(entrada.desde);
    const hasta = fechaCivilDesdeTexto(entrada.hasta);
    if (!desde.ok || !hasta.ok || hasta.valor < desde.valor) return err("IDENTIFICADOR_INVALIDO");
    return ok({ desde: desde.valor, hasta: hasta.valor });
  }
  const hoy = hoyEnArgentina(ahora);
  if (!hoy.ok) return err("IDENTIFICADOR_INVALIDO");
  const desde = sumarDias(hoy.valor, -(DIAS_DEL_PERIODO_POR_DEFECTO - 1));
  if (!desde.ok) return err("IDENTIFICADOR_INVALIDO");
  return ok({ desde: desde.valor, hasta: hoy.valor });
}

const paraLaPantalla = (p: PeriodoObservado): PeriodoParaLaPantalla => ({
  fechaDesde: p.fechaDesde,
  fechaHasta: p.fechaHasta,
  duracionDias: p.duracionDias,
  intervaloDistinto: p.intervaloDistinto,
  faltante: p.faltante,
  faltantePorDia: p.faltantePorDia,
  porcentaje: p.porcentaje,
  sinConsumoParaComparar: p.sinConsumoParaComparar,
  valor: p.valor,
  recetaCambio: p.recetaCambio,
  afectaVariasRecetas: p.afectaVariasRecetas,
  unicoConDiferencia: p.unicoConDiferencia,
  libroCambioDespuesDelConteo: p.libroCambioDespuesDelConteo,
  ajustesManualesNetos: p.ajustesManualesNetos,
  traspasosNetos: p.traspasosNetos,
});

type Leido = Readonly<{
  depositos: readonly DepositoParaElSelector[];
  nombres: ReadonlyMap<string, string>;
  depositoId: string | null;
  desde: string;
  hasta: string;
  filas: readonly FilaDeDiferenciaObservada[];
}>;

/** Las diferencias observadas de la sucursal elegida (o de un depósito suyo) en el período pedido. `crudo` es lo que vino en la dirección: acá se valida su forma. */
export function diferenciasDeLaSucursal(
  d: DependenciasDeDiferenciasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<DiferenciasParaLaPantalla>> {
  return accionDeStock<EntradaDeDiferencias, Leido, DiferenciasParaLaPantalla>(
    d.respuesta,
    crudo,
    entradaDeDiferencias,
    async (entrada) => {
      const rango = periodo(entrada, contexto.ahora);
      if (!rango.ok) return rango;
      const lista = await d.consultas().listarDepositos(contexto, { sucursalId });
      if (!lista.ok) return lista;
      const nombres = new Map(lista.valor.map((x) => [x.id, x.nombre] as const));
      const depositos = lista.valor
        .filter((x) => x.activo)
        .map((x) => ({ id: x.id, nombre: x.nombre }));
      if (entrada.depositoId !== undefined && !depositos.some((x) => x.id === entrada.depositoId))
        return err("DEPOSITO_NO_ENCONTRADO");
      const r = await d.consultas().diferenciaObservadaPorIngrediente(contexto, {
        sucursalId,
        ...(entrada.depositoId === undefined ? {} : { depositoId: entrada.depositoId }),
        desde: rango.valor.desde,
        hasta: rango.valor.hasta,
      });
      if (!r.ok) return r;
      if (r.valor.estado === "RECHAZADA") return err("DEPOSITO_NO_ENCONTRADO");
      return ok({
        depositos,
        nombres,
        depositoId: entrada.depositoId ?? null,
        desde: rango.valor.desde,
        hasta: rango.valor.hasta,
        filas: r.valor.filas,
      });
    },
    (leido): DiferenciasParaLaPantalla => ({
      depositos: leido.depositos,
      depositoId: leido.depositoId,
      desde: leido.desde,
      hasta: leido.hasta,
      moneda: "ARS",
      filas: leido.filas.map((f) => ({
        depositoId: f.depositoId,
        deposito: leido.nombres.get(f.depositoId) ?? null,
        articuloId: f.articuloId,
        nombre: f.nombre,
        unidadId: f.unidadId,
        sinDatoSuficiente: f.estado === "SIN_DATO_SUFICIENTE",
        periodos: f.periodos.map(paraLaPantalla),
        estable: f.tendencia?.sentido === "ESTABLE",
        recetaReal: f.recetaReal,
      })),
    }),
  );
}
