import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ImporteJson } from "../primitivas/dinero/importe";
import {
  cuentaAdmitidaPorMedio,
  TIPOS_DE_CUENTA,
  TIPOS_DE_MEDIO,
  type TipoDeCuenta,
  type TipoDeMedio,
} from "../modulos/caja/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { decidirLaCaja } from "./decidir-la-caja";
import {
  entradaDeAnularDevolucion,
  entradaDeDevolver,
  entradaDeLaHojaDeDevolver,
} from "./entradas-de-devolver";
import { accionDeCaja } from "./errores-de-caja";
import type { Web } from "./web";

/**
 * «Devolver» lo cobrado de un ticket y «Anular» esa devolución, desde la ficha del ticket (SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026: la maqueta M3 es de otra cosa, devolver un ingreso sin ticket).
 * Los casos de uso (`devolverDinero`, `anularDevolucion`) y la consulta de lo devolvible ya existen en caja; acá solo se arma la frontera web. Reglas:
 *  - **La caja y la sucursal las fija el servidor, nunca el pedido.** La sucursal es la de trabajo (validada contra el alcance); la caja es la ÚNICA abierta de esa sucursal con la
 *    jornada abierta (`decidirLaCaja`: una regla, un lugar). Sin una, o con más de una, el genérico «Esta acción no está permitida»: ante la duda cierra, nunca se elige una por la persona.
 *  - **El permiso lo exige el caso de uso adentro** (`devoluciones.registrar`: gerente y administrador); la pantalla no lo replica. El tope por cobranza, el efectivo que no alcanza (aviso, no bloquea)
 *    y la sesión en cierre los decide la base y el dominio: cualquier rechazo sale como el genérico.
 *  - **Repetir no duplica**: devolver y anular llevan la clave que generó la pantalla al abrir la hoja (la misma clave devuelve lo hecho con `yaExistia`; con otro contenido, rechazo). Dos devoluciones
 *    a la vez que no caben juntas: una entra y la otra es el genérico (lo impone la base, no esta capa).
 *  - **Dinero** como texto decimal con moneda (ARS); la lectura de la hoja trae los nombres de medio y cuenta para escribir cada línea; los ids de persona NO salen (sale el correo si se puede ver).
 * Previene: que la pantalla elija la caja o la sucursal, y que un reintento devuelva la plata dos veces.
 */

export type DependenciasDeDevolverWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCaja"]>,
    "devolverDinero" | "devolverDineroSinNotaDeCredito" | "anularDevolucion"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCaja"]>,
    "cobrosDevolublesDeUnOrigen" | "estadoDeLaCaja" | "listarMediosDePago" | "listarCuentasDeCobro"
  >;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

export type LineaCobradaParaLaPantalla = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** El tipo del medio (para el vocabulario) y su nombre propio si lo tiene. */
  medioTipo: string;
  medioNombre: string | null;
  cuentaNombre: string | null;
  /** Lo cobrado por ese par con las correcciones de medio ya aplicadas. */
  cobrado: ImporteJson;
}>;

export type DevolucionParaLaPantalla = Readonly<{
  devolucionId: string;
  importe: ImporteJson;
  motivo: string | null;
  registradaEn: string;
  /** El correo de quien la registró; `null` si no se puede mostrar. */
  registradaPor: string | null;
  anulada: boolean;
  /** Por qué medio salió la plata, con los nombres para escribirlo (también si el medio ya está dado de baja). */
  porMedio: readonly Readonly<{
    medioTipo: string;
    medioNombre: string | null;
    cuentaNombre: string | null;
    importe: ImporteJson;
  }>[];
}>;

const esTipoDeMedio = (tipo: string): tipo is TipoDeMedio =>
  (TIPOS_DE_MEDIO as readonly string[]).includes(tipo);
const esTipoDeCuenta = (tipo: string): tipo is TipoDeCuenta =>
  (TIPOS_DE_CUENTA as readonly string[]).includes(tipo);

/** Un medio activo que «Devolver» ofrece además de los del cobro (VFCP-10), con las cuentas de cobro activas de la sucursal de trabajo que ese medio admite. */
export type MedioParaDevolverParaLaPantalla = Readonly<{
  medioDePagoId: string;
  medioTipo: string;
  medioNombre: string | null;
  cuentas: readonly Readonly<{ cuentaDeCobroId: string; nombre: string }>[];
}>;

/** Lo que se devolvería al anular el ticket por un par (medio, cuenta), con los nombres para escribir la línea (VFCP-9). */
export type RestoParaLaPantalla = Readonly<{
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  medioTipo: string;
  medioNombre: string | null;
  cuentaNombre: string | null;
  importe: ImporteJson;
}>;

export type HojaDeDevolverParaLaPantalla = Readonly<{
  cobranzaId: string;
  lineas: readonly LineaCobradaParaLaPantalla[];
  /**
   * VFCP-9: lo que devuelve «Anular» en un ticket cobrado, por medio, calculado por el servidor con la misma regla que la devolución (una sola vez, `restoPorMedio`); `null` si no se puede
   * calcular sin ambigüedad (la pantalla no muestra la lista y el servidor rechaza al intentar). Es lo que se MUESTRA: la pantalla no manda importes.
   */
  resto: readonly RestoParaLaPantalla[] | null;
  /**
   * VFCP-10: los medios activos de la empresa que se pueden elegir para devolver (cualquiera, no solo los del cobro), cada uno con las cuentas activas de la sucursal de trabajo que admite. Es la
   * misma lectura que usa el cobro. El tope no se replica acá: lo calcula el servidor al devolver (cobrado menos lo ya devuelto).
   */
  medios: readonly MedioParaDevolverParaLaPantalla[];
  /** VFCP-9: la ÚNICA caja abierta de la sucursal de trabajo (la que decide `decidirLaCaja`) con su nombre; `null` si no hay una sola abierta (sin caja abierta no se puede anular un cobrado). */
  caja: Readonly<{ cajaId: string; nombre: string }> | null;
  yaDevuelto: ImporteJson;
  quedaPorDevolver: ImporteJson;
  devoluciones: readonly DevolucionParaLaPantalla[];
}>;

/** Lo que la hoja necesita para devolver una cobranza: lo cobrado por medio y cuenta (con nombres), lo ya devuelto, lo que queda y las devoluciones hechas. Es una LECTURA (`cajas.ver`). */
export function datosDeLaHojaDeDevolver(
  d: DependenciasDeDevolverWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  sucursalDeTrabajo: string | null = null,
): Promise<Respuesta<HojaDeDevolverParaLaPantalla>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeLaHojaDeDevolver,
    async (entrada) => {
      const cobros = await d.consultas().cobrosDevolublesDeUnOrigen(contexto, {
        cobranzaId: entrada.cobranzaId,
      });
      if (!cobros.ok) return cobros;
      const medios = await d.consultas().listarMediosDePago(contexto, { incluirInactivos: true });
      if (!medios.ok) return medios;
      const cuentas = await d
        .consultas()
        .listarCuentasDeCobro(contexto, { incluirInactivas: true });
      if (!cuentas.ok) return cuentas;
      const ids = [...new Set(cobros.valor.devoluciones.map((x) => x.registradoPor))];
      const personas = await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids });
      // Sin permiso para ver personas, la hoja sale con el correo en `null`; cualquier otro fallo no se esconde.
      if (
        !personas.ok &&
        !(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))
      )
        return err(personas.error);
      const correos = personas.ok ? personas.valor : new Map<string, string>();
      // La caja de la que saldría el dinero al anular (VFCP-9): la única abierta de la sucursal de trabajo. Si la lectura falla o no hay una sola, sale `null`: la hoja pide abrir la caja.
      let caja: Readonly<{ cajaId: string; nombre: string }> | null = null;
      if (sucursalDeTrabajo !== null) {
        const estado = await d
          .consultas()
          .estadoDeLaCaja(contexto, { sucursalId: sucursalDeTrabajo });
        if (estado.ok) {
          const decision = decidirLaCaja(estado.valor);
          if (decision.tipo === "LISTA") {
            const elegida = estado.valor.cajas.find((c) => c.cajaId === decision.cajaId);
            if (elegida !== undefined) caja = { cajaId: elegida.cajaId, nombre: elegida.nombre };
          }
        }
      }
      return ok({
        caja,
        sucursalDeTrabajo,
        cobranzaId: entrada.cobranzaId,
        cobros: cobros.valor,
        medios: new Map(medios.valor.medios.map((m) => [m.id, m])),
        cuentas: new Map(cuentas.valor.cuentas.map((c) => [c.id, c])),
        correoDe: (id: string) => correos.get(personaId(id)) ?? null,
      });
    },
    ({ cobranzaId, cobros, medios, cuentas, correoDe, caja, sucursalDeTrabajo: sucursal }) => ({
      cobranzaId,
      caja,
      medios: [...medios.values()]
        .filter((m) => m.activo)
        .map((m) => ({
          medioDePagoId: m.id,
          medioTipo: m.tipo,
          medioNombre: m.nombre,
          cuentas:
            sucursal === null
              ? []
              : [...cuentas.values()]
                  .filter(
                    (c) =>
                      c.activa &&
                      c.sucursalId === sucursal &&
                      esTipoDeMedio(m.tipo) &&
                      esTipoDeCuenta(c.tipo) &&
                      cuentaAdmitidaPorMedio(m.tipo, c.tipo),
                  )
                  .map((c) => ({ cuentaDeCobroId: c.id, nombre: c.nombre })),
        })),
      resto:
        cobros.restoPorMedio === null
          ? null
          : cobros.restoPorMedio.map((r) => ({
              medioDePagoId: r.medioDePagoId,
              cuentaDeCobroId: r.cuentaDeCobroId,
              medioTipo: medios.get(r.medioDePagoId)?.tipo ?? "",
              medioNombre: medios.get(r.medioDePagoId)?.nombre ?? null,
              cuentaNombre:
                r.cuentaDeCobroId === null
                  ? null
                  : (cuentas.get(r.cuentaDeCobroId)?.nombre ?? null),
              importe: r.importe,
            })),
      lineas: cobros.cobradoPorMedio.map((c) => ({
        medioDePagoId: c.medioDePagoId,
        cuentaDeCobroId: c.cuentaDeCobroId,
        medioTipo: medios.get(c.medioDePagoId)?.tipo ?? "",
        medioNombre: medios.get(c.medioDePagoId)?.nombre ?? null,
        cuentaNombre:
          c.cuentaDeCobroId === null ? null : (cuentas.get(c.cuentaDeCobroId)?.nombre ?? null),
        cobrado: c.importe,
      })),
      yaDevuelto: cobros.yaDevuelto,
      quedaPorDevolver: cobros.quedaPorDevolver,
      devoluciones: cobros.devoluciones.map((x) => ({
        devolucionId: x.devolucionId,
        importe: x.importe,
        motivo: x.motivo,
        registradaEn: x.registradoEn,
        registradaPor: correoDe(x.registradoPor),
        anulada: x.anulada,
        porMedio: x.porMedio.map((l) => ({
          medioTipo: medios.get(l.medioDePagoId)?.tipo ?? "",
          medioNombre: medios.get(l.medioDePagoId)?.nombre ?? null,
          cuentaNombre:
            l.cuentaDeCobroId === null ? null : (cuentas.get(l.cuentaDeCobroId)?.nombre ?? null),
          importe: l.importe,
        })),
      })),
    }),
  );
}

export type DevolucionHechaParaLaPantalla = Readonly<{
  devolucionId: string;
  quedaPorDevolver: ImporteJson;
  yaExistia: boolean;
}>;

/** Devuelve lo cobrado de un ticket por uno o varios medios, desde la ÚNICA caja abierta de la sucursal de trabajo (nunca la que diga el pedido). */
export function devolverLoCobrado(
  d: DependenciasDeDevolverWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<DevolucionHechaParaLaPantalla>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeDevolver,
    async (entrada) => {
      const estado = await d.consultas().estadoDeLaCaja(contexto, { sucursalId });
      if (!estado.ok) return estado;
      const decision = decidirLaCaja(estado.valor);
      if (decision.tipo !== "LISTA") return err("CAJA_REQUERIDA" as const);
      // C2 (DEC-VEN-112): el pedido de la excepción va por el caso de uso que exige su permiso; el servidor decide, no esta capa.
      const { sinNotaDeCredito, ...pedido } = entrada;
      const casos = d.casosDeUso();
      return sinNotaDeCredito === true
        ? casos.devolverDineroSinNotaDeCredito(contexto, { ...pedido, cajaId: decision.cajaId })
        : casos.devolverDinero(contexto, { ...pedido, cajaId: decision.cajaId });
    },
    (salida) => ({
      devolucionId: salida.devolucionId,
      quedaPorDevolver: salida.quedaPorDevolver,
      yaExistia: salida.yaExistia,
    }),
  );
}

export type DevolucionAnuladaParaLaPantalla = Readonly<{
  quedaPorDevolver: ImporteJson;
  yaExistia: boolean;
}>;

/** Anula una devolución entera (todas sus líneas o ninguna), con motivo. La sucursal y la sesión salen del propio pedido guardado: el caso de uso las valida contra el alcance. */
export function anularLaDevolucion(
  d: DependenciasDeDevolverWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DevolucionAnuladaParaLaPantalla>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeAnularDevolucion,
    (entrada) => d.casosDeUso().anularDevolucion(contexto, entrada),
    (salida) => ({ quedaPorDevolver: salida.quedaPorDevolver, yaExistia: salida.yaExistia }),
  );
}
