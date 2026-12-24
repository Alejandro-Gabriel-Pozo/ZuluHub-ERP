import type { ContextoOperativo } from "../../../contexto/contexto";
import type { TicketParaIncluir } from "../casos-de-uso/contrato";
import type { ClienteConCuenta } from "../persistencia/lecturas-para-cargar";
import { ES_UUID } from "../casos-de-uso/pedido-de-comprobante";
import { parsearDecimalFijo } from "../../../primitivas/cantidad/decimal-fijo";
import { ErrorDeValor } from "../../../primitivas/cantidad/errores";
import { TIPOS_DE_COMPROBANTE_FISCAL } from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { DependenciasDeVentaSinEmision } from "../casos-de-uso/contrato";
import type { ErrorDeVentaSinEmision } from "../casos-de-uso/errores";
import type { Concepto } from "../persistencia/repositorio-de-conceptos";
import type {
  BusquedaDeFactura,
  FacturaCandidata,
  MedioParaElegir,
} from "../persistencia/lecturas-para-cargar";
import { entrar, laSucursalDeLaPersona, type SucursalDeLaLista } from "./comprobantes";

type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;
/** Los centavos de un total en pesos escrito como texto (hasta dos decimales, mayor que cero y de a lo sumo 18 cifras, como al guardar); `null` si no lo es. */
function centavosDelTotal(texto: string): bigint | null {
  try {
    const centavos = parsearDecimalFijo(texto, 2, "importe");
    return centavos > 0n && centavos < 10n ** 18n ? centavos : null;
  } catch (e) {
    if (e instanceof ErrorDeValor) return null;
    throw e;
  }
}
/** El mayor entero que la columna del número admite (`integer`): más es un error de la base, no una búsqueda. */
const MAXIMO_DE_UN_ENTERO_DE_LA_BASE = 2_147_483_647;
const LECTURA = { aislamiento: "serializable", soloLectura: true } as const;
/** Una factura se busca por un texto de a lo sumo esto: más largo no es un nombre. */
const CARACTERES_MAXIMOS_DE_LA_BUSQUEDA = 80;

export type LetraDeLaCarga = "A" | "B" | "C";
/** El siguiente número que se SUGIERE para un tipo en un punto (`null`: no hay nada que sugerir; el campo queda vacío). Es una sugerencia: se guarda el que confirma la persona. */
export type SiguientePorTipo = Readonly<{ tipo: string; numero: number | null }>;

export type PuntoParaCargar = Readonly<{
  id: string;
  numero: number;
  emisorId: string;
  /** Las letras que el emisor del punto puede emitir en la fecha (vacías si su condición no se puede verificar: falla cerrado). */
  letrasPermitidas: readonly LetraDeLaCarga[];
  letrasVerificables: boolean;
  siguientes: readonly SiguientePorTipo[];
}>;

export type DatosParaCargar = Readonly<{
  sucursal: SucursalDeLaLista;
  sucursalesParaElegir: readonly SucursalDeLaLista[];
  /** La fecha para la que se calcularon las letras (la pedida o, si no, hoy en Argentina). */
  fecha: string;
  puntos: readonly PuntoParaCargar[];
  /** Los conceptos ACTIVOS de la empresa con su alícuota por defecto. */
  conceptos: readonly Concepto[];
  medios: readonly MedioParaElegir[];
}>;

export type EntradaDeLosDatosParaCargar = Readonly<{
  sucursalElegida?: string | null | undefined;
  fecha?: string | undefined;
}>;
export type EntradaDeLasFacturasParaUnaNota = Readonly<{
  sucursalElegida?: string | null | undefined;
  numero?: number | undefined;
  texto?: string | undefined;
}>;
export type EntradaDelTopeDelComprobante = Readonly<{ fecha: string; total: string }>;
export type EstadoDelTope = "PERMITIDO" | "HAY_QUE_IDENTIFICAR" | "SIN_TOPE";

/**
 * Las lecturas del formulario de CARGA MANUAL de un comprobante (CVC-3c-1; solo leen; guard `ventas_cargadas.cargar`: gerente, administrador y operador dentro de su alcance). Todo sale de la UNA sucursal en la
 * que trabaja la persona (la elegida si es de su alcance y está abierta, la única abierta si no eligió; si no, `SUCURSAL_NO_ELEGIDA` o `SUCURSAL_FUERA_DE_ALCANCE`; nunca «todas») y de su empresa: un punto de otra
 * sucursal o de otra empresa no aparece. No cambian el caso de uso de cargar: el servidor sigue validando todo al guardar; esto solo alimenta lo que la pantalla ofrece.
 *  - Datos para cargar: los puntos ACTIVOS de la sucursal con las letras que su emisor puede emitir en la fecha, el siguiente número sugerido por tipo (el mayor VIGENTE + 1; si no hay ninguno, el número inicial del
 *    punto para ese tipo; si tampoco, nada; el anulado libera su número y no cuenta), los conceptos activos y los medios de pago activos. Solo los tipos de carga manual (Factura T y los tiques entran por el importador).
 *  - Facturas para una nota: las facturas vigentes de la sucursal con su saldo acreditable, por número o por nombre (con tope).
 *  - Tope: dice si un TOTAL en una fecha llega al tope del consumidor final (la regla y el monto viven en fiscal; el monto no sale al navegador). Solo informa: qué hace la pantalla con eso no se decide acá.
 * Previene: ofrecer una letra que el emisor no puede emitir, sugerir el número de otro punto o de un anulado, mostrar un punto de otra sucursal y calcular el tope en el navegador. Chequeo:
 * `test/integracion/venta-sin-emision-datos-para-cargar.test.ts`.
 */
export function armarDatosParaCargar(dependencias: DependenciasDeVentaSinEmision) {
  return {
    datosParaCargarUnComprobante: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLosDatosParaCargar = {},
    ): Promise<R<DatosParaCargar>> => {
      const hoy = hoyEnArgentina(contexto.ahora);
      if (!hoy.ok) return err("FECHA_INVALIDA");
      let fecha: string = hoy.valor;
      if (entrada.fecha !== undefined) {
        const pedida = fechaCivilDesdeTexto(entrada.fecha);
        if (!pedida.ok) return err("FECHA_INVALIDA");
        if (pedida.valor > hoy.valor) return err("FECHA_FUERA_DE_RANGO");
        fecha = pedida.valor;
      }
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const elegibles = await entrar(tx, contexto, dependencias, "ventas_cargadas.cargar");
        if (!elegibles.ok) return elegibles;
        const abiertas = elegibles.valor.filter((s) => s.activa);
        const resuelta = laSucursalDeLaPersona(abiertas, entrada.sucursalElegida);
        if (!resuelta.ok) return resuelta;
        const sucursal = resuelta.valor;
        const letrasPorEmisor = new Map<string, readonly LetraDeLaCarga[] | null>();
        const puntos: PuntoParaCargar[] = [];
        const delaSucursal = (await tx.puntosExternos.listar(contexto.empresaId, false)).filter(
          (p) => p.sucursalId === sucursal.id && p.estado === "ACTIVO",
        );
        for (const punto of delaSucursal) {
          if (!letrasPorEmisor.has(punto.emisorId)) {
            letrasPorEmisor.set(
              punto.emisorId,
              await tx.letrasDelEmisor.letrasPermitidas(contexto.empresaId, punto.emisorId, fecha),
            );
          }
          const letras = letrasPorEmisor.get(punto.emisorId) ?? null;
          const mayores = await tx.lecturasParaCargar.mayorNumeroVigente(
            contexto.empresaId,
            punto.id,
            TIPOS_DE_COMPROBANTE_FISCAL,
          );
          const iniciales = await tx.puntosExternos.numerosIniciales(contexto.empresaId, punto.id);
          puntos.push({
            id: punto.id,
            numero: punto.numero,
            emisorId: punto.emisorId,
            letrasPermitidas: letras ?? [],
            letrasVerificables: letras !== null,
            siguientes: TIPOS_DE_COMPROBANTE_FISCAL.map((tipo) => {
              const mayor = mayores.find((m) => m.tipo === tipo);
              if (mayor !== undefined) return { tipo, numero: mayor.numero + 1 };
              const inicial = iniciales.find((i) => i.tipo === tipo);
              return { tipo, numero: inicial === undefined ? null : inicial.numero };
            }),
          });
        }
        return ok({
          sucursal,
          sucursalesParaElegir: abiertas,
          fecha,
          puntos,
          conceptos: await tx.conceptosDeVentaCargada.listar(contexto.empresaId, false),
          medios: await tx.lecturasParaCargar.mediosDePagoActivos(contexto.empresaId),
        });
      });
    },

    facturasParaUnaNota: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLasFacturasParaUnaNota = {},
    ): Promise<R<readonly FacturaCandidata[]>> => {
      const busqueda = laBusqueda(entrada);
      if (!busqueda.ok) return busqueda;
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const elegibles = await entrar(tx, contexto, dependencias, "ventas_cargadas.cargar");
        if (!elegibles.ok) return elegibles;
        const resuelta = laSucursalDeLaPersona(
          elegibles.valor.filter((s) => s.activa),
          entrada.sucursalElegida,
        );
        if (!resuelta.ok) return resuelta;
        return ok(
          await tx.lecturasParaCargar.facturasCandidatas(
            contexto.empresaId,
            resuelta.valor.id,
            busqueda.valor,
          ),
        );
      });
    },

    /** Los clientes con cuenta habilitada para el campo «Cliente» (guard `ventas_cargadas.cargar`): nombre y documento, sin saldos. */
    clientesParaCargar: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ texto: string }>,
    ): Promise<R<readonly ClienteConCuenta[]>> =>
      dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await entrar(tx, contexto, dependencias, "ventas_cargadas.cargar");
        if (!previo.ok) return previo;
        return ok(await tx.lecturasParaCargar.clientesConCuenta(contexto.empresaId, entrada.texto));
      }),

    /** Ese cliente, si es de la empresa y tiene la cuenta habilitada; si no, `CLIENTE_SIN_CUENTA_HABILITADA`. Es la comprobación del servidor de lo que manda el formulario. */
    clienteParaCargar: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ clienteId: string }>,
    ): Promise<R<ClienteConCuenta>> => {
      if (!ES_UUID.test(entrada.clienteId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await entrar(tx, contexto, dependencias, "ventas_cargadas.cargar");
        if (!previo.ok) return previo;
        const cliente = await tx.lecturasParaCargar.clienteConCuenta(
          contexto.empresaId,
          entrada.clienteId,
        );
        return cliente === null ? err("CLIENTE_SIN_CUENTA_HABILITADA") : ok(cliente);
      });
    },

    /** Los tickets sin facturar que la factura de ese cliente podría incluir, en la sucursal de la persona (guard `ventas_cargadas.cargar`). */
    ticketsParaIncluir: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{
        clienteId: string;
        sucursalElegida?: string | null | undefined;
        fecha: string;
        exceptoComprobanteId?: string | null | undefined;
      }>,
    ): Promise<R<readonly TicketParaIncluir[]>> => {
      if (!ES_UUID.test(entrada.clienteId)) return err("IDENTIFICADOR_INVALIDO");
      const fecha = fechaCivilDesdeTexto(entrada.fecha);
      if (!fecha.ok) return err("FECHA_INVALIDA");
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const elegibles = await entrar(tx, contexto, dependencias, "ventas_cargadas.cargar");
        if (!elegibles.ok) return elegibles;
        const resuelta = laSucursalDeLaPersona(
          elegibles.valor.filter((s) => s.activa),
          entrada.sucursalElegida ?? null,
        );
        if (!resuelta.ok) return resuelta;
        return ok(
          await tx.cuentaDelComprobante.ticketsParaIncluir(contexto, {
            clienteId: entrada.clienteId,
            sucursalId: resuelta.valor.id,
            fecha: fecha.valor,
            exceptoComprobanteId: entrada.exceptoComprobanteId ?? null,
          }),
        );
      });
    },

    topeDelComprobante: async (
      contexto: ContextoOperativo,
      entrada: EntradaDelTopeDelComprobante,
    ): Promise<R<Readonly<{ estado: EstadoDelTope }>>> => {
      const fecha = fechaCivilDesdeTexto(entrada.fecha);
      if (!fecha.ok) return err("FECHA_INVALIDA");
      const total = centavosDelTotal(entrada.total);
      if (total === null) return err("IMPORTE_INVALIDO");
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await entrar(tx, contexto, dependencias, "ventas_cargadas.cargar");
        if (!previo.ok) return previo;
        return ok({ estado: await tx.controlDelTope.evaluar(fecha.valor, total) });
      });
    },
  };
}

/** Cómo se busca una factura: un número entero positivo o un texto corto (nunca los dos, ni nada más); sin nada, las más nuevas. */
function laBusqueda(
  entrada: EntradaDeLasFacturasParaUnaNota,
): Resultado<BusquedaDeFactura, "FILTRO_INVALIDO"> {
  if (entrada.numero !== undefined && entrada.texto !== undefined) return err("FILTRO_INVALIDO");
  if (entrada.numero !== undefined) {
    return Number.isInteger(entrada.numero) &&
      entrada.numero >= 1 &&
      entrada.numero <= MAXIMO_DE_UN_ENTERO_DE_LA_BASE
      ? ok({ numero: entrada.numero })
      : err("FILTRO_INVALIDO");
  }
  if (entrada.texto !== undefined) {
    const texto = entrada.texto.trim();
    return texto.length >= 1 && texto.length <= CARACTERES_MAXIMOS_DE_LA_BUSQUEDA
      ? ok({ texto })
      : err("FILTRO_INVALIDO");
  }
  return ok({});
}
