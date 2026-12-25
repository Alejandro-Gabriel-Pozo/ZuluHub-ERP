import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CobroDeConcepto } from "../modulos/tarifas/publico";
import { leerElPedidoDeAgregarRegla, leerElPedidoDeQuitarRegla } from "./entradas-de-tarifas";
import { accionDeReservas, traducirErrorDeTarifas } from "./errores-de-reservas";
import { esDeLaSucursal, type DependenciasDeTarifasWeb } from "./tarifas-web";

/**
 * Las reglas por día y por feriado de «Tarifas» (P4b; maqueta aprobada, DEC-RES-077). La ocupación de la regla la arma el SERVIDOR según cómo se cobra el concepto (el navegador solo dice
 * «todas», un armado o una cantidad); el tipo, el signo y el rango del valor los decide el caso de uso. Chequeo: `test/integracion/tarifas-web.test.ts`.
 */
type Ocupacion = Readonly<{
  clave: string | null;
  adultos: number | null;
  armadoId: string | null;
}>;

/** «Todas» se guarda sin clave (una sola forma de decirlo); un reemplazo por persona o por menor lleva la de su cobro. `elegida`: el armado, la cantidad de adultos o `""`. */
export function ocupacionDeLaRegla(
  cobro: CobroDeConcepto,
  tipo: string,
  elegida: string,
): Ocupacion {
  const nada = { adultos: null, armadoId: null };
  if (cobro === "POR_ARMADO") {
    return elegida === ""
      ? { clave: null, ...nada }
      : { clave: "ARMADO", adultos: null, armadoId: elegida };
  }
  if (cobro === "POR_CANTIDAD_DE_ADULTOS") {
    return elegida === ""
      ? { clave: null, ...nada }
      : { clave: "ADULTOS", adultos: Number(elegida), armadoId: null };
  }
  const porPersona = cobro === "POR_MENOR" ? "MENOR" : "ADULTO";
  return { clave: tipo === "REEMPLAZO" ? porPersona : null, ...nada };
}

type Guardada = Readonly<{ reglaId: string; yaExistia: boolean }>;

export function agregarLaRegla(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Guardada>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeAgregarRegla,
    async (p) => {
      const ficha = await d.consultas().verTarifa(contexto, { tarifaId: p.tarifaId });
      if (!ficha.ok || ficha.valor.tarifa.sucursalId !== sucursalId) return null;
      const concepto = ficha.valor.conceptos.find((c) => c.productoId === p.productoId);
      if (concepto === undefined) return null;
      return d.casosDeUso().cargarRegla(contexto, {
        id: p.claveDeCreacion,
        tarifaId: p.tarifaId,
        versionEsperada: p.versionEsperada,
        periodoId: p.temporadaId,
        cuando: p.cuando,
        diaDeSemana: p.cuando === "FERIADO" ? null : Number(p.diaDeSemana),
        productoId: p.productoId,
        categoriaId: p.categoriaId === "" ? null : p.categoriaId,
        ...ocupacionDeLaRegla(concepto.cobro, p.tipo, p.ocupacion),
        tipo: p.tipo,
        valor: p.valor,
      });
    },
    (s) => ({ reglaId: s.regla.id, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}

/** «Quitar» es cargar la misma combinación sin tipo ni valor: nada se borra. Repetido, es la misma fila. */
export function quitarLaRegla(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Guardada>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeQuitarRegla,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().cargarRegla(contexto, {
            id: p.claveDeCreacion,
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            periodoId: p.temporadaId,
            ...p.combinacion,
            tipo: null,
            valor: null,
          })
        : null,
    (s) => ({ reglaId: s.regla.id, yaExistia: s.yaExistia }),
    traducirErrorDeTarifas,
  );
}
