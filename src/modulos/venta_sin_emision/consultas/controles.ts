import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID } from "../casos-de-uso/pedido-de-comprobante";
import { MAXIMO_DE_COBROS_POR_COMPROBANTE } from "../casos-de-uso/vinculos-en-tx";
import { centavosDeUnImporte } from "../../../primitivas/comprobante-fiscal/desglose";
import type { DependenciasDeVentaSinEmision, TxDeVentaSinEmision } from "../casos-de-uso/contrato";
import type { ErrorDeVentaSinEmision } from "../casos-de-uso/errores";
import { armarConsultasDeComprobantes } from "./comprobantes";
import { armarDatosParaCargar } from "./datos-para-cargar";
import { armarListas } from "./listas";
import type { DECLARACIONES_DE_CONSULTAS_DE_VENTA_SIN_EMISION } from "./declaraciones";
import type {
  Alcance,
  CobroParaVincular,
  CursorDeCobros,
  CursorDeComprobantes,
  FacturaConDiferencia,
  FacturaSinCobro,
  TipoDeCobro,
  TramoSinNumero,
  VinculoConCobroAnulado,
} from "../persistencia/lecturas-de-controles";

type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;
type Pagina<T, C> = Readonly<{ filas: readonly T[]; siguiente: C | null }>;

const LIMITE_POR_OMISION = 50;
const LIMITE_MAXIMO = 100;
const MAXIMO_DE_TRAMOS = 500;
/** El mayor `integer` de la base: un número de ticket no pasa de ahí. */
export const MAYOR_NUMERO_DE_TICKET = 2147483647;

/** El límite pedido (1 a 100; 50 si no viene); cualquier otra cosa se rechaza. */
function limiteValido(limite: number | undefined): Resultado<number, "LIMITE_INVALIDO"> {
  if (limite === undefined) return ok(LIMITE_POR_OMISION);
  return Number.isInteger(limite) && limite >= 1 && limite <= LIMITE_MAXIMO
    ? ok(limite)
    : err("LIMITE_INVALIDO");
}

function cursorDeComprobantes(
  c: CursorDeComprobantes | undefined,
): Resultado<CursorDeComprobantes | null, "CURSOR_INVALIDO"> {
  if (c === undefined) return ok(null);
  const fecha = fechaCivilDesdeTexto(c.fecha);
  return fecha.ok && ES_UUID.test(c.id)
    ? ok({ fecha: fecha.valor, id: c.id })
    : err("CURSOR_INVALIDO");
}

/**
 * Lo previo común a toda consulta de control: el guard (`ventas_cargadas.ver`), que la empresa opere y el alcance de sucursales de quien mira (`TODAS` no filtra por sucursal; una lista, solo esas; sin alcance no se ve nada).
 * Cierra por defecto: sin persona o sin permiso no hay lectura.
 */
async function entrar(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeVentaSinEmision,
): Promise<R<Alcance>> {
  const permiso = await exigirAccion(dependencias.reglas, "ventas_cargadas.ver", () =>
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

/** Una página: se lee una fila de más para saber si sigue algo y de dónde. */
function pagina<T, C>(
  filas: readonly T[],
  limite: number,
  cursorDe: (ultima: T) => C,
): Pagina<T, C> {
  const hayMas = filas.length > limite;
  const visibles = hayMas ? filas.slice(0, limite) : filas;
  const ultima = visibles[visibles.length - 1];
  return { filas: visibles, siguiente: hayMas && ultima !== undefined ? cursorDe(ultima) : null };
}

const LECTURA = { aislamiento: "read committed", soloLectura: true } as const;

export type EntradaDeFacturasDelControl = Readonly<{
  limite?: number | undefined;
  despuesDe?: CursorDeComprobantes | undefined;
}>;

export type EntradaDeCobrosParaVincular = Readonly<{
  /** `YYYY-MM-DD` de la jornada de caja, inclusive. */
  desde?: string | undefined;
  hasta?: string | undefined;
  tipo?: TipoDeCobro | undefined;
  sucursalId?: string | undefined;
  /** Solo los que no están en ningún comprobante vigente. */
  soloLibres?: boolean | undefined;
  /** Número de ticket o importe exacto (texto decimal) del cobro buscado. */
  buscar?:
    Readonly<{ ticketNumero?: number | undefined; importe?: string | undefined }> | undefined;
  /** Solo estos cobros (de 1 a 50): para saber cuáles de los elegidos se pueden vincular todavía. */
  cobroIds?: readonly string[] | undefined;
  limite?: number | undefined;
  despuesDe?: Readonly<{ registradoEn: Date; id: string }> | undefined;
}>;

/**
 * Los controles de «Comprobantes de venta cargados» (CVC-4a-2; DEC-CVC-008): solo informan, nunca bloquean ni escriben, dentro de las sucursales del alcance de quien mira. Importes como texto decimal. Cada página tiene
 * orden total (desempate por id), así dos páginas seguidas no repiten ni saltean filas; lo que cruza tablas se lee en una sola sentencia (un solo snapshot).
 * Criterios elegidos, a confirmar (se declaran en el PR): el inicio del rango de huecos es el número inicial del punto o, si no hay, el menor cargado; solo las FACTURAS entran en los controles de cobro (las notas no); lo pendiente de completar cuenta como cargado en los huecos;
 * «quién pagó» no se muestra hasta PR-E1.
 */
export function crearConsultasDeVentaSinEmision(dependencias: DependenciasDeVentaSinEmision) {
  return {
    ...armarListas(dependencias),
    ...armarConsultasDeComprobantes(dependencias),
    ...armarDatosParaCargar(dependencias),
    huecosDeNumeracion: async (
      contexto: ContextoOperativo,
    ): Promise<R<Readonly<{ tramos: readonly TramoSinNumero[]; hayMas: boolean }>>> =>
      dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias);
        if (!alcance.ok) return alcance;
        const tramos = await tx.lecturasDeControles.huecosDeNumeracion(
          contexto.empresaId,
          alcance.valor,
          MAXIMO_DE_TRAMOS + 1,
        );
        return ok({
          tramos: tramos.slice(0, MAXIMO_DE_TRAMOS),
          hayMas: tramos.length > MAXIMO_DE_TRAMOS,
        });
      }),

    facturasSinCobroVinculado: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeFacturasDelControl = {},
    ): Promise<R<Pagina<FacturaSinCobro, CursorDeComprobantes>>> => {
      const limite = limiteValido(entrada.limite);
      if (!limite.ok) return limite;
      const cursor = cursorDeComprobantes(entrada.despuesDe);
      if (!cursor.ok) return cursor;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias);
        if (!alcance.ok) return alcance;
        const filas = await tx.lecturasDeControles.facturasSinCobroVinculado(
          contexto.empresaId,
          alcance.valor,
          cursor.valor,
          limite.valor + 1,
        );
        return ok(pagina(filas, limite.valor, (f) => ({ fecha: f.fecha, id: f.comprobanteId })));
      });
    },

    diferenciasContraLaCaja: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeFacturasDelControl = {},
    ): Promise<R<Pagina<FacturaConDiferencia, CursorDeComprobantes>>> => {
      const limite = limiteValido(entrada.limite);
      if (!limite.ok) return limite;
      const cursor = cursorDeComprobantes(entrada.despuesDe);
      if (!cursor.ok) return cursor;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias);
        if (!alcance.ok) return alcance;
        const filas = await tx.lecturasDeControles.diferenciasContraLaCaja(
          contexto.empresaId,
          alcance.valor,
          cursor.valor,
          limite.valor + 1,
        );
        return ok(pagina(filas, limite.valor, (f) => ({ fecha: f.fecha, id: f.comprobanteId })));
      });
    },

    vinculosConCobroAnulado: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ limite?: number | undefined; despuesDe?: string | undefined }> = {},
    ): Promise<R<Pagina<VinculoConCobroAnulado, string>>> => {
      const limite = limiteValido(entrada.limite);
      if (!limite.ok) return limite;
      if (entrada.despuesDe !== undefined && !ES_UUID.test(entrada.despuesDe)) {
        return err("CURSOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias);
        if (!alcance.ok) return alcance;
        const filas = await tx.lecturasDeControles.vinculosConCobroAnulado(
          contexto.empresaId,
          alcance.valor,
          entrada.despuesDe ?? null,
          limite.valor + 1,
        );
        return ok(pagina(filas, limite.valor, (f) => f.vinculoId));
      });
    },

    cobrosParaVincular: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeCobrosParaVincular = {},
    ): Promise<R<Pagina<CobroParaVincular, CursorDeCobros>>> => {
      const limite = limiteValido(entrada.limite);
      if (!limite.ok) return limite;
      const desde = entrada.desde === undefined ? null : fechaCivilDesdeTexto(entrada.desde);
      const hasta = entrada.hasta === undefined ? null : fechaCivilDesdeTexto(entrada.hasta);
      if ((desde !== null && !desde.ok) || (hasta !== null && !hasta.ok)) {
        return err("FILTRO_INVALIDO");
      }
      if (desde?.ok && hasta?.ok && desde.valor > hasta.valor) return err("FILTRO_INVALIDO");
      if (
        entrada.tipo !== undefined &&
        !["TICKET", "INGRESO_DE_DINERO", "OTRO"].includes(entrada.tipo)
      ) {
        return err("FILTRO_INVALIDO");
      }
      if (entrada.sucursalId !== undefined && !ES_UUID.test(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const buscar = entrada.buscar;
      if (
        buscar !== undefined &&
        ((buscar.ticketNumero === undefined && buscar.importe === undefined) ||
          (buscar.ticketNumero !== undefined &&
            !(
              Number.isInteger(buscar.ticketNumero) &&
              buscar.ticketNumero >= 1 &&
              buscar.ticketNumero <= MAYOR_NUMERO_DE_TICKET
            )) ||
          (buscar.importe !== undefined && centavosDeUnImporte(buscar.importe) === null))
      ) {
        return err("FILTRO_INVALIDO");
      }
      const cobroIds = entrada.cobroIds;
      if (
        cobroIds !== undefined &&
        (cobroIds.length < 1 ||
          cobroIds.length > MAXIMO_DE_COBROS_POR_COMPROBANTE ||
          !cobroIds.every((id) => ES_UUID.test(id)))
      ) {
        return err("FILTRO_INVALIDO");
      }
      const despuesDe = entrada.despuesDe;
      if (
        despuesDe !== undefined &&
        (!(despuesDe.registradoEn instanceof Date) ||
          Number.isNaN(despuesDe.registradoEn.getTime()) ||
          !ES_UUID.test(despuesDe.id))
      ) {
        return err("CURSOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const alcance = await entrar(tx, contexto, dependencias);
        if (!alcance.ok) return alcance;
        const filas = await tx.lecturasDeControles.cobrosParaVincular(
          contexto.empresaId,
          alcance.valor,
          {
            desde: desde?.ok ? desde.valor : undefined,
            hasta: hasta?.ok ? hasta.valor : undefined,
            tipo: entrada.tipo,
            sucursalId: entrada.sucursalId,
            soloLibres: entrada.soloLibres,
            buscar,
            cobroIds,
          },
          despuesDe ?? null,
          limite.valor + 1,
        );
        return ok(
          pagina(filas, limite.valor, (f) => ({ registradoEn: f.registradoEn, id: f.cobroId })),
        );
      });
    },
  } satisfies Record<keyof typeof DECLARACIONES_DE_CONSULTAS_DE_VENTA_SIN_EMISION, unknown>;
}

export type ConsultasDeVentaSinEmision = ReturnType<typeof crearConsultasDeVentaSinEmision>;
