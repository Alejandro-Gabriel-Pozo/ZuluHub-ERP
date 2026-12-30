import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { CodigoDeVentas } from "../capacidades/experiencia/respuesta-de-ventas";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeCerrarLaMesaALaHabitacion,
  entradaDeLaSucursalDeTrabajo,
  entradaDeVenderALaHabitacion,
} from "./entradas-de-cobrar";
import { accionDeCobrar } from "./errores-de-cobrar";
import { presentarLaVentaACuenta, type VentaACuentaParaLaPantalla } from "./vender-a-cuenta-web";
import type { Web } from "./web";

/**
 * «Cargar a la habitación» (DEC-RES-101): la lista de habitaciones para elegir y las dos acciones que cargan la venta (mostrador y mesa). Cada caso de uso y consulta exige sus permisos, su
 * aislamiento y su transacción; acá solo se arma el pedido (la sucursal la fija el servidor, nunca el navegador) y se traducen los dos rechazos que tienen texto del dueño: la habitación
 * no permite, y el huésped ya salió. Todo lo demás cae en el genérico del cobro.
 */

export type HabitacionesParaCargarParaLaPantalla = Readonly<{
  habitaciones: readonly Readonly<{
    estadiaId: string;
    habitacion: string;
    titular: string;
    puedeCargar: boolean;
  }>[];
}>;

const CON_TEXTO_PROPIO = {
  ESTADIA_SIN_CONSUMOS: "VENTAS_HABITACION_SIN_CONSUMOS",
  ESTADIA_NO_EN_CASA: "VENTAS_HABITACION_YA_SALIO",
} as const satisfies Readonly<Record<string, CodigoDeVentas>>;

function conSuTexto<S>(resultado: Resultado<S, unknown>): Resultado<S, unknown> {
  if (resultado.ok || typeof resultado.error !== "string") return resultado;
  return Object.hasOwn(CON_TEXTO_PROPIO, resultado.error)
    ? err({ codigo: CON_TEXTO_PROPIO[resultado.error as keyof typeof CON_TEXTO_PROPIO] })
    : resultado;
}

/** La sucursal la puso el servidor; vacía es «sin sucursal elegida» y no se consulta (nunca «todas»). */
export type DependenciasDeHabitacionesParaCargar = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeReservas"]>, "habitacionesParaCargar">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Las habitaciones con huésped de la sucursal de trabajo. Es una LECTURA; sin el permiso (o con Reservas cerrado) sale el genérico y la pantalla no ofrece el botón. */
export function listarLasHabitacionesParaCargar(
  d: DependenciasDeHabitacionesParaCargar,
  contexto: ContextoOperativo,
  sucursalDeTrabajo: string,
): Promise<Respuesta<HabitacionesParaCargarParaLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    sucursalDeTrabajo,
    entradaDeLaSucursalDeTrabajo,
    (sucursalId) => d.consultas().habitacionesParaCargar(contexto, { sucursalId }),
    (lista): HabitacionesParaCargarParaLaPantalla => ({
      habitaciones: lista.map((h) => ({
        estadiaId: h.estadiaId,
        habitacion: h.habitacion,
        titular: h.titular,
        puedeCargar: h.puedeCargar,
      })),
    }),
  );
}

export type DependenciasDeCargarEnElMostrador = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeVentas"]>, "venderALaHabitacion">;
  respuesta: DependenciasDeRespuesta;
}>;

export function venderLaVentaALaHabitacion(
  d: DependenciasDeCargarEnElMostrador,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<VentaACuentaParaLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    sucursalId === "" ? null : crudo,
    entradaDeVenderALaHabitacion,
    async (entrada) =>
      conSuTexto(
        await d.casosDeUso().venderALaHabitacion(contexto, {
          cuentaId: entrada.cuentaId,
          ejemplarId: entrada.ejemplarId,
          sucursalId,
          lineas: entrada.lineas,
          totalEsperado: entrada.totalEsperado,
          confirmaciones: entrada.confirmaciones,
          estadiaId: entrada.estadiaId,
        }),
      ),
    presentarLaVentaACuenta,
  );
}

export type DependenciasDeCargarLaMesa = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeSalon"]>, "cerrarMesaALaHabitacion">;
  respuesta: DependenciasDeRespuesta;
}>;

export function cerrarLaMesaALaHabitacion(
  d: DependenciasDeCargarLaMesa,
  contexto: ContextoOperativo,
  sucursalDeTrabajo: string,
  crudo: unknown,
): Promise<Respuesta<VentaACuentaParaLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    sucursalDeTrabajo === "" ? null : crudo,
    entradaDeCerrarLaMesaALaHabitacion,
    async (entrada) =>
      conSuTexto(
        await d.casosDeUso().cerrarMesaALaHabitacion(contexto, {
          cuentaId: entrada.cuentaId,
          ejemplarId: entrada.ejemplarId,
          estadiaId: entrada.estadiaId,
          totalEsperado: entrada.totalEsperado,
          confirmaciones: entrada.confirmaciones,
          sucursalDeTrabajo,
        }),
      ),
    presentarLaVentaACuenta,
  );
}
