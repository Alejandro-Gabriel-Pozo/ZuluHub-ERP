import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { leerImporteEnCentavos } from "../modulos/compras/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * Las tolerancias de las diferencias de compra: leerlas y guardarlas. Ver pide `diferencias_de_compra.ver`; guardar, `compras.configurar_tolerancias` y la empresa en tres vías; los decide el servidor. Campo vacío = «no definida».
 * El importe llega en pesos como texto decimal y viaja al caso de uso en CENTAVOS, sin pasar por `number`. Se guarda con la versión que la persona vio: con los mismos valores no escribe; si otra persona cambió antes, se rechaza.
 * Chequeo: `test/integracion/compras-tolerancias-web.test.ts`.
 */
export type DependenciasDeToleranciasWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "configurarTolerancias">;
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "obtenerTolerancias">;
  respuesta: DependenciasDeRespuesta;
}>;

/** `""` = no definida. Porcentajes como texto decimal; el importe, en pesos. */
export type ToleranciasParaLaPantalla = Readonly<{
  version: number;
  cantidad: string;
  precio: string;
  importe: string;
  recepcion: string;
}>;

export function cargarLasTolerancias(
  d: DependenciasDeToleranciasWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<ToleranciasParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().obtenerTolerancias(contexto),
    (r) => ({
      version: r.version,
      cantidad: r.tolerancias.cantidad ?? "",
      precio: r.tolerancias.precio ?? "",
      importe: r.tolerancias.importe ?? "",
      recepcion: r.tolerancias.recepcion ?? "",
    }),
  );
}

const forma = z.strictObject({
  version: z.string().regex(/^(0|[1-9][0-9]{0,8})$/),
  cantidad: texto,
  precio: texto,
  importe: texto,
  recepcion: texto,
});

const oNada = (valor: string): string | null => (valor === "" ? null : valor);

export function guardarLasTolerancias(
  d: DependenciasDeToleranciasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ sinCambios: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    async (entrada) => {
      let importe: string | null = null;
      if (entrada.importe !== "") {
        const centavos = leerImporteEnCentavos(entrada.importe);
        if (centavos === null) return err("TOLERANCIA_INVALIDA");
        importe = centavos.toString();
      }
      return d.casosDeUso().configurarTolerancias(contexto, {
        versionEsperada: Number(entrada.version),
        cantidad: oNada(entrada.cantidad),
        precio: oNada(entrada.precio),
        importe,
        recepcion: oNada(entrada.recepcion),
      });
    },
    (salida) => ({ sinCambios: salida.sinCambios }),
  );
}
