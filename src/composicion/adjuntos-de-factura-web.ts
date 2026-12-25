import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeDescargarAdjunto } from "./entradas-de-adjuntos";
import { entradaDeFichaDeFactura } from "./entradas-de-facturas";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * Los adjuntos de una factura para la pantalla (tramo 3b/B1; dueño, 18/12/2026: el empleado ve y descarga TODOS los adjuntos de las facturas que ya ve, DEC-COM-203). Son LECTURAS: no escriben ni auditan y repetirlas da lo mismo.
 *  · El objetivo es SIEMPRE la factura (`COMPROBANTE`): de esta capa no se puede pedir el adjunto de un pago, aunque el pedido lo diga (campos de más se rechazan). La descarga saca el objetivo del adjunto mismo y la consulta mira el
 *    permiso sobre ese objetivo real: un adjunto de un pago, para quien no puede pagar, es el mismo error que uno que no existe.
 *  · Quién ve qué lo decide la guarda del servidor (`guarda-de-adjuntos.ts`): la factura que la persona ya ve en su pantalla; sin acceso, el mismo error que una que no existe. La factura anulada se ve.
 *  · Todo sale campo por campo: nombre, tipo, tamaño y fecha; de los anulados (siguen en la lista y se bajan, DEC-COM-243), además cuándo, por qué y el CORREO de quien anuló (como el historial de la factura; sin permiso de ver personas, `null`). Nunca un id de persona ni la clave del objeto en el almacén. La URL de descarga es un permiso al portador de 60 s y no se registra; sin almacén configurado, el genérico.
 * Previene: bajar el archivo de otra empresa o de un pago ajeno, y que el navegador elija el objetivo. Chequeo: `test/integracion/compras-adjuntos-de-factura-web.test.ts`.
 */

export type DependenciasDeAdjuntosWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarAdjuntos" | "descargarAdjunto"
  >;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type AdjuntoParaLaPantalla = Readonly<{
  adjuntoId: string;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  /** ISO 8601 (UTC). */
  registradoEn: string;
  /** `null` si está vigente. */
  anulacion: Readonly<{ por: string | null; en: string; motivo: string }> | null;
}>;

export type AdjuntosDeLaFacturaParaLaPantalla = Readonly<{
  adjuntos: readonly AdjuntoParaLaPantalla[];
  /** Si se muestran «Subir archivo» y «Anular»; lo decide el servidor. */
  puedeEscribir: boolean;
}>;

export type DescargaParaLaPantalla = Readonly<{
  nombre: string;
  tipo: string;
  /** Un permiso al portador de 60 s: no se registra ni se guarda. */
  url: string;
}>;

/**
 * Quien no puede ver (sin permiso, fuera de alcance, de otro pago) recibe lo MISMO que ante algo que no existe (condición de Padre, 18/12/2026: «sin acceso = mismo error que inexistente»): así el error no confirma que un id exista. Un fallo
 * que no es de acceso (la base, el almacén) NO se esconde.
 */
const RECHAZOS_DE_IDENTIDAD: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

const COMO_INEXISTENTE: ReadonlySet<unknown> = new Set([
  "SIN_PERMISO",
  "SUCURSAL_FUERA_DE_ALCANCE",
  "PAGO_NO_ENCONTRADO",
  "ADJUNTO_NO_ENCONTRADO",
  "COMPROBANTE_NO_ENCONTRADO",
]);
function sinDelatar<R extends Readonly<{ ok: boolean }>>(
  r: R,
): R | Readonly<{ ok: false; error: "ADJUNTO_NO_ENCONTRADO" }> {
  if (r.ok) return r;
  return COMO_INEXISTENTE.has((r as { error?: unknown }).error)
    ? ({ ok: false, error: "ADJUNTO_NO_ENCONTRADO" } as const)
    : r;
}

/** Los adjuntos (vigentes y anulados) de una factura de la empresa, del más viejo al más nuevo. */
export function adjuntosDeLaFactura(
  d: DependenciasDeAdjuntosWeb,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<AdjuntosDeLaFacturaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { comprobanteId },
    entradaDeFichaDeFactura,
    async (entrada) => {
      const lista = await d
        .consultas()
        .listarAdjuntos(contexto, { objetivo: { tipo: "COMPROBANTE", id: entrada.comprobanteId } });
      if (!lista.ok) return sinDelatar(lista);
      const ids = [
        ...new Set(lista.valor.adjuntos.flatMap((a) => (a.anulacion ? [a.anulacion.por] : []))),
      ];
      const personas =
        ids.length === 0
          ? ok(new Map<string, string>())
          : await d.consultasDeIdentidad().personasParaMostrar(contexto, { ids });
      // Sin permiso para ver personas, la lista sale sin «quién»; cualquier otro fallo (base, entrada) no se esconde.
      if (
        !personas.ok &&
        !(typeof personas.error === "string" && RECHAZOS_DE_IDENTIDAD.has(personas.error))
      )
        return err(personas.error);
      const correos = personas.ok ? personas.valor : new Map<string, string>();
      return ok({
        adjuntos: lista.valor.adjuntos,
        puedeEscribir: lista.valor.puedeEscribir,
        correoDe: (id: string) => correos.get(personaId(id)) ?? null,
      });
    },
    ({ adjuntos, puedeEscribir, correoDe }) => ({
      puedeEscribir,
      adjuntos: adjuntos.map((a) => ({
        adjuntoId: a.adjuntoId,
        nombre: a.nombre,
        tipo: a.tipo,
        tamanoEnBytes: a.tamanoEnBytes,
        registradoEn: a.registradoEn,
        anulacion: a.anulacion
          ? { por: correoDe(a.anulacion.por), en: a.anulacion.en, motivo: a.anulacion.motivo }
          : null,
      })),
    }),
  );
}

/** La URL firmada para bajar un adjunto (vigente o anulado) que la persona puede ver; sin almacén configurado o sin acceso, el genérico. */
export function descargarElAdjunto(
  d: DependenciasDeAdjuntosWeb,
  contexto: ContextoOperativo,
  adjuntoId: string,
): Promise<Respuesta<DescargaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { adjuntoId },
    entradaDeDescargarAdjunto,
    async (entrada) => {
      const descarga = await d.consultas().descargarAdjunto(contexto, entrada);
      return sinDelatar(descarga);
    },
    (x) => ({ nombre: x.nombre, tipo: x.tipo, url: x.url }),
  );
}
