import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { accionDeWeb } from "./accion-de-web";
import { entradaDeDiagnosticarActivacion } from "./entradas-de-facturacion";
import type { DependenciasDeFacturacionWeb } from "./facturacion-web";

/**
 * «Activar facturación» (DEC-FIS-049) para la web. Vive aparte de `facturacion-web.ts` (que ya está en el tope de tamaño) y sigue sus mismas reglas: el
 * `contexto` lo resuelve el servidor, la entrada se valida con lista de permitidos y la respuesta ya sale traducida.
 */

/** Un paso de «Activar facturación» tal como lo ve la pantalla: solo nombres (ningún texto de ARCA, credencial ni certificado). */
export type PasoDeActivacionParaLaPantalla = Readonly<{
  paso: "CERTIFICADO" | "SERVICIO" | "PUNTO_DE_VENTA";
  estado: "LISTO" | "FALLA" | "PENDIENTE";
  motivo:
    | "CERTIFICADO_FALTANTE"
    | "CERTIFICADO_VENCIDO"
    | "CERTIFICADO_NO_SIRVE"
    | "CUIT_NO_REPRESENTADA"
    | "SERVICIO_NO_AUTORIZADO"
    | "SIN_PUNTOS_DE_VENTA"
    | "NO_FIGURA"
    | "REPETIDO"
    | "DADO_DE_BAJA"
    | "BLOQUEADO"
    | "SOLO_CAEA"
    | null;
}>;

export type DiagnosticoDeActivacionParaLaPantalla = Readonly<{
  numero: number;
  pasos: readonly PasoDeActivacionParaLaPantalla[];
  arcaNoResponde: boolean;
  puedePasar: boolean;
  condicion: "MONOTRIBUTO" | "RESPONSABLE_INSCRIPTO" | "OTRA" | "SIN_DATO";
  numerosDeArcaParaUsar: readonly number[];
}>;

/**
 * «Activar facturación» (DEC-FIS-049): los tres pasos de un punto de venta de pruebas, de solo lectura. El `puntoDeVentaId` es lo único que
 * viaja del navegador; el servidor valida permiso y empresa. Solo estados y motivos con nombre: ninguna credencial de acceso, certificado ni texto de ARCA.
 */
export function diagnosticarActivacion(
  d: DependenciasDeFacturacionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DiagnosticoDeActivacionParaLaPantalla>> {
  return accionDeWeb(
    d.respuesta,
    crudo,
    entradaDeDiagnosticarActivacion,
    (entrada) => d.casosDeUso().diagnosticarActivacion(contexto, entrada),
    (s) => ({
      numero: s.numero,
      pasos: s.pasos.map((p) => ({ paso: p.paso, estado: p.estado, motivo: p.motivo })),
      arcaNoResponde: s.arcaNoResponde,
      puedePasar: s.puedePasar,
      condicion: s.condicion,
      numerosDeArcaParaUsar: [...s.numerosDeArcaParaUsar],
    }),
  );
}
