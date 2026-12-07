import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeFichaDeFactura } from "./entradas-de-facturas";
import { entradaDeAnularMarca, entradaDeMarcarSalida } from "./entradas-de-salidas-de-un-gasto";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Esa salida ya tiene factura» en la ficha de un gasto (Compras GS-MARCA): las salidas de Caja candidatas y las marcas vigentes (lectura), marcar y anular la marca (escrituras). Cada una pide su permiso al servidor
 * (`gastos.ver`, `gastos.registrar`, `gastos.anular`), con su alcance, su idempotencia y su transacción: acá solo se arma el pedido.
 *  - **La empresa y la persona salen del contexto.** Los ids de persona NO salen: quién marcó sale como su correo (o `null`).
 *  - Ninguna lleva importes ni nombres de terceros (la salida tiene el mismo importe que el gasto).
 *  - Los errores de negocio, también `SALIDA_YA_MARCADA`, salen como el genérico (`errores-de-compras.ts`).
 * Previene: una marca con la empresa o la persona que diga el navegador y un id de persona en la pantalla. Chequeo: `test/integracion/compras-salida-con-gasto-web.test.ts`.
 */

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

export type DependenciasDeSalidasDeUnGastoWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "salidasCandidatasParaUnGasto">;
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "marcarSalidaConGasto" | "anularMarcaDeSalida"
  >;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type SalidasDeUnGastoParaLaPantalla = Readonly<{
  candidatas: readonly Readonly<{ salidaId: string; fechaNegocio: string; motivo: string }>[];
  marcadas: readonly Readonly<{
    marcaId: string;
    /** La fecha y el motivo de la salida marcada; `null` si no se puede mostrar (otra sucursal fuera del alcance). */
    salida: Readonly<{ fechaNegocio: string; motivo: string }> | null;
    motivoDeLaMarca: string;
    /** El correo de quien marcó; `null` si no se puede mostrar. */
    registradoPor: string | null;
    registradoEn: string;
  }>[];
}>;

/** Las candidatas y las marcas vigentes de un gasto. Sin `gastos.ver`, o con un gasto que no existe o fuera de alcance, el genérico. */
export function salidasDeUnGasto(
  d: DependenciasDeSalidasDeUnGastoWeb,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<SalidasDeUnGastoParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { comprobanteId },
    entradaDeFichaDeFactura,
    async (entrada) => {
      const r = await d.consultas().salidasCandidatasParaUnGasto(contexto, entrada);
      if (!r.ok) return r;
      if (r.valor === null) return err("COMPROBANTE_NO_ENCONTRADO");
      const ids = [...new Set(r.valor.marcadas.map((m) => m.registradoPor))];
      const personas =
        ids.length === 0
          ? null
          : await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids });
      if (
        personas !== null &&
        !personas.ok &&
        !(typeof personas.error === "string" && MOTIVOS_DE_RECHAZO.has(personas.error))
      ) {
        return err(personas.error);
      }
      const correos = personas?.ok === true ? personas.valor : new Map<string, string>();
      return ok({ salidas: r.valor, correoDe: (id: string) => correos.get(personaId(id)) ?? null });
    },
    ({ salidas, correoDe }) => ({
      candidatas: salidas.candidatas.map((c) => ({
        salidaId: c.salidaId,
        fechaNegocio: c.fechaNegocio,
        motivo: c.motivo,
      })),
      marcadas: salidas.marcadas.map((m) => ({
        marcaId: m.marcaId,
        salida:
          m.salida === null
            ? null
            : { fechaNegocio: m.salida.fechaNegocio, motivo: m.salida.motivo },
        motivoDeLaMarca: m.motivoDeLaMarca,
        registradoPor: correoDe(m.registradoPor),
        registradoEn: m.registradoEn,
      })),
    }),
  );
}

/** «Esa salida ya tiene factura»: marca la salida contra el gasto. Repetir el mismo envío no marca dos veces (`yaExistia`). */
export function marcarLaSalida(
  d: DependenciasDeSalidasDeUnGastoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ marcaId: string; yaExistia: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeMarcarSalida,
    (entrada) =>
      d.casosDeUso().marcarSalidaConGasto(contexto, {
        clave: entrada.clave,
        salidaId: entrada.salidaId,
        comprobanteId: entrada.comprobanteId,
        motivo: entrada.motivo,
      }),
    (salida) => ({ marcaId: salida.marcaId, yaExistia: salida.yaExistia }),
  );
}

/** Anula la marca de una salida (con motivo): la salida vuelve a contar. Repetir el mismo envío no anula dos veces (`yaExistia`). */
export function anularLaMarca(
  d: DependenciasDeSalidasDeUnGastoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularMarca,
    (entrada) =>
      d.casosDeUso().anularMarcaDeSalida(contexto, {
        clave: entrada.clave,
        marcaId: entrada.marcaId,
        motivo: entrada.motivo,
      }),
    (salida) => ({ yaExistia: salida.yaExistia }),
  );
}
