import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ExcepcionDeNegativo } from "../modulos/stock/publico";
import type { PlatoCompartidoAnulado } from "../modulos/ventas/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { err } from "../primitivas/resultado/resultado";
import { leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { accionDeStock } from "./errores-de-stock";
import type { Web } from "./web";

/**
 * Las excepciones de existencia negativa (DEC-STK-025; pedido del dueño del 17/12/2026): un reporte diario en Stock y un aviso al cerrar la venta, los dos
 * LECTURAS de lo que el libro ya auditó en la transacción del cierre (`CONTROL_EXCEPCION`). Ninguno escribe, ninguno frena la venta ni cambia el control
 * `stock.existencia_negativa` o la confirmación de quien cierra.
 *  - **Solo con `stock.ver`**: lo decide la consulta en el servidor; sin el permiso el reporte sale como el genérico y el aviso simplemente no viaja.
 *  - **El día es la fecha de negocio** del movimiento (la jornada de la sucursal: zona de Argentina, UTC-3, y su hora de corte), nunca la hora de registro ni la zona del servidor. Sin día pedido, la jornada de hoy de esa sucursal.
 *  - **Platos compartidos de tickets anulados** (DEC-STK-031): el mismo reporte lista, del mismo día, los que hay que corregir con un ajuste si se volvieron a vender (lo resuelve ventas).
 *  - **La sucursal la pone el servidor** (la elegida en el dispositivo, validada contra el alcance); el reporte nunca mira otra.
 *  - **El aviso del cierre no rompe la idempotencia:** solo se calcula para una venta recién hecha (`yaExistia: false`); repetir el cobro devuelve lo cobrado SIN aviso, y un
 *    fallo al leerlo no toca la venta (sin aviso). Cantidad como texto decimal exacto, sin valorizar.
 */

export type DependenciasDeExcepcionesWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeStock"]>,
    "excepcionesDeNegativoDelDia" | "listarDepositos"
  >;
  platosCompartidos: () => Pick<
    ReturnType<Web["consultaDePlatosCompartidosAnulados"]>,
    "platosCompartidosAnulados"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type ExcepcionParaLaPantalla = Readonly<{
  movimientoId: string;
  /** El nombre del producto; `null` si ya no figura. */
  nombre: string | null;
  depositoId: string;
  /** El nombre del depósito; `null` si ya no figura en la lista de la sucursal. */
  deposito: string | null;
  /** Texto decimal exacto, negativo. */
  existenciaResultante: string;
}>;

export type ExcepcionesParaLaPantalla = Readonly<{
  /** AAAA-MM-DD, el día que se está mirando. */
  fecha: string;
  filas: readonly ExcepcionParaLaPantalla[];
  /** Platos compartidos de tickets anulados ese día que hay que mirar (DEC-STK-031). */
  platosCompartidos: readonly PlatoCompartidoAnulado[];
}>;

const forma = z.object({ fecha: z.string().max(10).optional() }).strict();

function entradaDelDia(
  crudo: unknown,
): Resultado<Readonly<{ fecha: string | undefined }>, ErrorDeEntrada> {
  const leida = leer(forma, crudo);
  return leida.ok ? ok({ fecha: leida.valor.fecha }) : leida;
}

/** El día pedido, si lo hay (sin él la consulta pone la jornada de hoy de la sucursal). Una fecha mal formada es el genérico: nada se adivina. */
function dia(pedido: string | undefined): Resultado<string | undefined, "IDENTIFICADOR_INVALIDO"> {
  if (pedido === undefined) return ok(undefined);
  const f = fechaCivilDesdeTexto(pedido);
  return f.ok ? ok(f.valor) : err("IDENTIFICADOR_INVALIDO");
}

type Leido = Readonly<{
  fecha: string;
  nombres: ReadonlyMap<string, string>;
  filas: readonly ExcepcionDeNegativo[];
  platosCompartidos: readonly PlatoCompartidoAnulado[];
}>;

/** Las excepciones del día de la sucursal elegida. `crudo` es lo que vino en la dirección: acá se valida su forma. */
export function excepcionesDelDia(
  d: DependenciasDeExcepcionesWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ExcepcionesParaLaPantalla>> {
  return accionDeStock<Readonly<{ fecha: string | undefined }>, Leido, ExcepcionesParaLaPantalla>(
    d.respuesta,
    crudo,
    entradaDelDia,
    async (entrada) => {
      const fecha = dia(entrada.fecha);
      if (!fecha.ok) return fecha;
      const r = await d.consultas().excepcionesDeNegativoDelDia(contexto, {
        sucursalId,
        ...(fecha.valor === undefined ? {} : { fecha: fecha.valor }),
      });
      if (!r.ok) return r;
      if (r.valor.estado === "RECHAZADA") return err("IDENTIFICADOR_INVALIDO");
      const lista = await d.consultas().listarDepositos(contexto, { sucursalId });
      if (!lista.ok) return lista;
      const platos = await d
        .platosCompartidos()
        .platosCompartidosAnulados(contexto, { sucursalId, fecha: r.valor.fecha });
      if (!platos.ok) return platos;
      return ok({
        fecha: r.valor.fecha,
        nombres: new Map(lista.valor.map((x) => [x.id, x.nombre] as const)),
        filas: r.valor.filas,
        platosCompartidos: platos.valor,
      });
    },
    (leido): ExcepcionesParaLaPantalla => ({
      fecha: leido.fecha,
      filas: leido.filas.map((f) => ({
        movimientoId: f.movimientoId,
        nombre: f.nombre,
        depositoId: f.depositoId,
        deposito: leido.nombres.get(f.depositoId) ?? null,
        existenciaResultante: f.existenciaResultante,
      })),
      platosCompartidos: leido.platosCompartidos,
    }),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// El aviso al cerrar la venta
// ---------------------------------------------------------------------------------------------------------------

export type DependenciasDelAvisoDeNegativo = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeStock"]>, "excepcionesDeNegativoDeUnaVenta">;
}>;

/** Lo que suma el aviso a la venta cobrada: los nombres de los productos que quedaron en negativo (sin repetir, por orden de aparición). Ausente si no hay nada o no corresponde. */
export type AvisoDeNegativoParaLaPantalla = Readonly<{ existenciaNegativa?: readonly string[] }>;

/**
 * Suma a una venta ya cobrada el aviso «quedó stock en negativo en: …», SOLO si la venta es nueva (`yaExistia: false`) y quien cobra tiene `stock.ver` (lo decide la
 * consulta con el servidor). Cualquier rechazo o fallo al leer devuelve la venta tal cual: el aviso es una ayuda y la venta ya está hecha y confirmada.
 */
export async function conAvisoDeNegativo<
  V extends Readonly<{ ejemplarId: string; yaExistia: boolean }>,
>(
  d: DependenciasDelAvisoDeNegativo,
  contexto: ContextoOperativo,
  respuesta: Respuesta<V>,
): Promise<Respuesta<V & AvisoDeNegativoParaLaPantalla>> {
  if (!respuesta.ok || respuesta.dato.yaExistia) return respuesta;
  const ejemplarId = respuesta.dato.ejemplarId;
  // Un fallo al leer (de la base o de la red) nunca toca la venta: se queda sin aviso.
  const leidas = await Promise.resolve()
    .then(() => d.consultas().excepcionesDeNegativoDeUnaVenta(contexto, { ejemplarId }))
    .catch(() => null);
  if (leidas === null || !leidas.ok) return respuesta;
  const nombres = [
    ...new Set(
      leidas.valor.flatMap((f) => (f.nombre === null || f.nombre === "" ? [] : [f.nombre])),
    ),
  ];
  return nombres.length === 0
    ? respuesta
    : { ok: true, dato: { ...respuesta.dato, existenciaNegativa: nombres } };
}
