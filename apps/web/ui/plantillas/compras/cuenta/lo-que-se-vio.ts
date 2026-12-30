import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { FacturaAbiertaParaElegir } from "./modelo-de-cuenta";

const AVISO_DE_OTRO_PAGO = "COMPRAS_OTRO_PAGO_REGISTRADO";

export const esElAvisoDeOtroPago = (resultado: ResultadoDeCuenta): boolean =>
  resultado.estado === "ERROR" && resultado.error.codigo === AVISO_DE_OTRO_PAGO;

/** Lo que se recuerda entre envíos del mismo formulario: lo mandado la última vez y el importe de otro pago que la persona ya vio con eso escrito. */
export type LoAvisado = {
  mandado: string;
  visto: Readonly<{ importe: string; con: string }> | null;
};

export const sinNadaAvisado = (): LoAvisado => ({ mandado: "", visto: null });

/** Lo que la persona escribió o eligió: sin las confirmaciones ni lo que la pantalla agrega sola. */
const loEscrito = (datos: FormData): string =>
  JSON.stringify(
    [...datos.entries()].filter(
      ([campo]) =>
        campo !== "avisado" && campo !== "confirmaEfectivoNegativo" && !campo.startsWith("visto:"),
    ),
  );

/**
 * Suma al envío de «Pagar a cuenta» qué mostraba la pantalla de cada factura. Después del aviso de otro pago, el mismo «Guardar» registra igual, salvo que haya entrado algo más. Lo ya visto se sigue mandando
 * aunque en el medio salga otro aviso (el de la caja en negativo), mientras no cambie lo escrito: si no, cada confirmación borraba la otra y no se registraba nunca.
 * No pisa lo que ya viaja: un reintento manda exactamente lo mismo que el primer envío.
 */
export const conLoQueSeVio =
  (
    accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>,
    facturas: readonly FacturaAbiertaParaElegir[],
    avisado: { current: LoAvisado },
  ) =>
  (previo: ResultadoDeCuenta, datos: FormData): Promise<ResultadoDeCuenta> => {
    for (const f of facturas) {
      const campo = `visto:${f.comprobanteId}`;
      if (!datos.has(campo))
        datos.set(campo, `${f.pendiente}|${(f.pagosImputados ?? []).join(",")}`);
    }
    const escrito = loEscrito(datos);
    const memoria = avisado.current;
    if (previo.estado === "ERROR" && esElAvisoDeOtroPago(previo))
      memoria.visto = {
        importe: String(previo.error.parametros?.["importe"]),
        con: memoria.mandado,
      };
    if (memoria.visto !== null && memoria.visto.con === escrito)
      datos.set("avisado", memoria.visto.importe);
    else memoria.visto = null;
    memoria.mandado = escrito;
    return accion(previo, datos);
  };
