import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { texto } from "../capacidades/vocabulario/vocabulario";
import { ok } from "../primitivas/resultado/resultado";
import type { EscritorDePlanilla } from "../puertos/escritor-de-planilla";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { hojasDeLaCajaDelDia } from "./caja-del-dia-exportacion-hojas";
import { correosDe, type ConsultasDeCorreos } from "./correos-de-personas";
import { correrYTraducir } from "./errores-de-cierre";
import type { Web } from "./web";

/**
 * La descarga de la caja del día a Excel. El caso de uso decide permisos y alcance, lee en una transacción y audita; acá se arman las hojas y el archivo. La sucursal la pone el servidor
 * (la elegida y verificada), nunca el pedido; del pedido solo llega la fecha de la jornada, que valida el caso de uso. Nunca sale un archivo a medias: o entero o el error.
 */
export type DependenciasDeExportacionDeLaCaja = Readonly<{
  casos: () => Pick<ReturnType<Web["casosDeUsoDeCaja"]>, "exportarCajaDelDia">;
  consultasDeIdentidad: ConsultasDeCorreos;
  /** Las sucursales con su nombre (las del alcance de quien pide). Una que no está se rotula vacía. */
  sucursales: (contexto: ContextoOperativo) => Promise<ReadonlyMap<string, string>>;
  escritor: EscritorDePlanilla;
  respuesta: DependenciasDeRespuesta;
}>;

export type ArchivoDeLaCaja = Readonly<{ nombre: string; contenido: Uint8Array }>;

export function exportarLaCajaDelDia(
  d: DependenciasDeExportacionDeLaCaja,
  contexto: ContextoOperativo,
  sucursalId: string,
  fecha: string | undefined,
): Promise<Respuesta<ArchivoDeLaCaja>> {
  return correrYTraducir(
    d.respuesta,
    async () => {
      const r = await d
        .casos()
        .exportarCajaDelDia(contexto, { sucursalId, fechaDeNegocio: fecha ?? "" });
      if (!r.ok) return r;
      const correos = await correosDe(d.consultasDeIdentidad, contexto, [
        ...new Set([
          ...r.valor.movimientos.map((m) => m.registradoPor),
          ...r.valor.cobros.map((c) => c.cobro.registradoPor),
        ]),
      ]);
      if (!correos.ok) return correos;
      const sucursal = (await d.sucursales(contexto)).get(sucursalId) ?? "";
      const contenido = await d.escritor.escribir(
        hojasDeLaCajaDelDia({
          fechaDeNegocio: r.valor.fechaDeNegocio,
          sucursal,
          conciliacion: r.valor.conciliacion,
          movimientos: r.valor.movimientos,
          cobros: r.valor.cobros,
          correos: correos.valor,
        }),
      );
      return ok({ fecha: r.valor.fechaDeNegocio, contenido });
    },
    ({ fecha: dia, contenido }) => ({
      nombre: `${texto({}, "caja.pantalla.titulo")}_${dia}.xlsx`,
      contenido,
    }),
  );
}
