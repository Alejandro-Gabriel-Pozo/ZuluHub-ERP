import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAnularAdjunto,
  entradaDeConfirmarSubida,
  entradaDePedirSubida,
} from "./entradas-de-adjuntos";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * Subir y anular los adjuntos de una factura desde la pantalla (DEC-COM-192 y 243: el Empleado incluido). El objetivo es SIEMPRE la factura: la pantalla no puede pedir un adjunto de un pago. Quién puede y sobre qué sucursales lo decide el
 * servidor (`guarda-de-adjuntos.ts`); repetir no duplica (la subida tiene su id, anular es idempotente). La subida va en dos pasos (pedir la URL firmada y confirmar) con el archivo directo al almacén.
 * A diferencia de las otras acciones, pedir y confirmar devuelven un MOTIVO cerrado para que la pantalla diga qué pasó y qué hacer (DEC-PAN-138); lo que no es de acceso, de tipo, de tamaño, del tope ni del almacén es «no se pudo subir».
 * El detalle de una falla nunca sale: solo el motivo. Chequeo: `subida-de-adjunto-de-factura-web.test.ts`.
 */
export type MotivoDeSubida = "TIPO" | "TAMANO" | "TOPE" | "ALMACEN" | "NO_PERMITIDO" | "NO_SE_PUDO";

export type ResultadoDeSubida<T> =
  | Readonly<{ ok: true; dato: T }>
  | Readonly<{ ok: false; motivo: MotivoDeSubida; error: ErrorPublico }>;

export type DependenciasDeSubidaWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "pedirSubidaDeAdjunto" | "confirmarSubidaDeAdjunto" | "anularAdjunto"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type SubidaParaLaPantalla = Readonly<{
  subidaId: string;
  url: string;
  cabeceras: Readonly<Record<string, string>>;
}>;

const MOTIVOS: Readonly<Record<string, MotivoDeSubida>> = {
  ARCHIVO_TIPO_NO_ADMITIDO: "TIPO",
  ARCHIVO_TAMANO_INVALIDO: "TAMANO",
  ADJUNTO_TOPE: "TOPE",
  ALMACEN_NO_DISPONIBLE: "ALMACEN",
  SIN_PERMISO: "NO_PERMITIDO",
  SUCURSAL_FUERA_DE_ALCANCE: "NO_PERMITIDO",
  COMPROBANTE_NO_ENCONTRADO: "NO_PERMITIDO",
  COMPROBANTE_ANULADO: "NO_PERMITIDO",
  ADJUNTO_NO_ENCONTRADO: "NO_PERMITIDO",
  MODULO_EN_DESARROLLO: "NO_PERMITIDO",
  MODULO_NO_ACTIVO: "NO_PERMITIDO",
  MODULO_EN_SOLO_LECTURA: "NO_PERMITIDO",
  SIN_CAPACIDAD: "NO_PERMITIDO",
};

const rechazo = (motivo: MotivoDeSubida): ResultadoDeSubida<never> => ({
  ok: false,
  motivo,
  error: errorDeCodigo(
    motivo === "ALMACEN" ? "ADJUNTOS_NO_DISPONIBLES" : "COMPRAS_ACCION_NO_PERMITIDA",
  ),
});

async function conMotivo<T, S>(
  d: DependenciasDeSubidaWeb,
  trabajo: () => Promise<
    Readonly<{ ok: true; valor: S }> | Readonly<{ ok: false; error: unknown }>
  >,
  salida: (valor: S) => T,
): Promise<ResultadoDeSubida<T>> {
  try {
    const r = await trabajo();
    if (r.ok) return { ok: true, dato: salida(r.valor) };
    return rechazo((typeof r.error === "string" ? MOTIVOS[r.error] : undefined) ?? "NO_SE_PUDO");
  } catch (error) {
    d.respuesta.registrar(
      `[adjuntos] falla inesperada: ${error instanceof Error ? error.name : "desconocida"}`,
    );
    return rechazo("NO_SE_PUDO");
  }
}

export function pedirSubidaDeAdjuntoDeFactura(
  d: DependenciasDeSubidaWeb,
  contexto: ContextoOperativo,
  comprobanteId: string,
  crudo: unknown,
): Promise<ResultadoDeSubida<SubidaParaLaPantalla>> {
  const entrada = entradaDePedirSubida(crudo);
  if (!entrada.ok) return Promise.resolve(rechazo("NO_SE_PUDO"));
  return conMotivo(
    d,
    () =>
      d.casosDeUso().pedirSubidaDeAdjunto(contexto, {
        ...entrada.valor,
        objetivo: { tipo: "COMPROBANTE", id: comprobanteId },
      }),
    (s) => ({ subidaId: s.subidaId, url: s.subida.url, cabeceras: s.subida.cabeceras }),
  );
}

export function confirmarSubidaDeAdjuntoDeFactura(
  d: DependenciasDeSubidaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<ResultadoDeSubida<null>> {
  const entrada = entradaDeConfirmarSubida(crudo);
  if (!entrada.ok) return Promise.resolve(rechazo("NO_SE_PUDO"));
  return conMotivo(
    d,
    () => d.casosDeUso().confirmarSubidaDeAdjunto(contexto, entrada.valor),
    () => null,
  );
}

/** Anular un adjunto de una factura: nada se borra (queda «Anulado»). Que ya estuviera anulado se trata como hecho: la pantalla se vuelve a leer y lo muestra anulado. */
export function anularElAdjuntoDeFactura(
  d: DependenciasDeSubidaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularAdjunto,
    async (entrada) => {
      const r = await d.casosDeUso().anularAdjunto(contexto, entrada);
      return !r.ok && r.error === "ADJUNTO_YA_ANULADO"
        ? { ok: true as const, valor: { anulado: true as const, yaExistia: true } }
        : r;
    },
    () => null,
  );
}
