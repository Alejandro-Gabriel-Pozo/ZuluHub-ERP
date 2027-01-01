import {
  aplicarNotaDeCreditoEnTx,
  repetirSiLaNotaYaSeAplico,
} from "../modulos/cuenta_corriente/publico";
import type { ContextoOperativo } from "../contexto/contexto";
import { devueltoDeLaCobranza } from "../modulos/caja/publico";
import { documentosQueCuentan } from "../modulos/ventas/publico";
import { contextoDeSistema, facturacionDeComprobantes } from "../modulos/fiscal/publico";
import { importeCero } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { empresaId as aEmpresaId, type EmpresaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ManejadorDeTrabajo } from "../puertos/cola-de-trabajos";
import type { Conexiones, TxDeApp } from "./conexiones";
import { contextoDeTrabajoDeUnaPersona } from "./contextos";
import { marcaDeLaEmpresaEnTx } from "./marca-de-la-empresa";
import { reintentarPorDia } from "./reintento-diario";
import { rutaDeLaNotaSobreFactura } from "./ruta-de-nota-sobre-factura";
import { tipoDeFalla } from "./tipo-de-falla";

/**
 * C1 (dueño, 17/12/2026; DEC-CCL-020): una nota de crédito de venta AUTORIZADA baja la deuda del cliente. La composición es el ÚNICO lugar donde se tocan fiscal (la nota y la factura), ventas (el ticket), caja (lo ya
 * devuelto) y cuenta corriente (el libro). Dos piezas, ninguna dentro de la transacción de autorización fiscal (si el libro fallara, no puede deshacer una autorización que ARCA ya dio):
 *  · el BARRIDO (`encolarNotasDeCredito`), que corre en cada pasada del cron: por empresa, las notas AUTORIZADAS desde `CORTE_DE_NOTAS_DE_CREDITO` sin marca se encolan, una por comprobante (clave determinista);
 *  · el MANEJADOR del trabajo, una transacción por nota con el contexto OPERATIVO de la persona que la emitió (el libro exige un actor; no se inventa uno de sistema).
 * Demora: lo que tarde el siguiente pasaje del cron (cada 15 minutos de 10 a 16 UTC; hasta la mañana si la nota sale de noche): es una decisión de implementación, no cambia la regla.
 */
export const TRABAJO_APLICAR_NOTA_DE_CREDITO = "cuenta_corriente.aplicar_nota_de_credito";

/**
 * Desde cuándo se aplican notas: las ya autorizadas antes NO bajan deuda solas (regularizarlas cambia saldos reales y es otro paso, con «ver» sin escribir y el OK del dueño). 17/12/2026 00:00 en Argentina.
 * SUPUESTO (DEC-CCL-020) declarado en el PR: las notas autorizadas entre esa hora y la puesta en marcha sí se aplican; si hay alguna ya compensada a mano, se ajusta esta fecha antes de mergear.
 */
export const CORTE_DE_NOTAS_DE_CREDITO = new Date("2026-12-17T03:00:00.000Z");
/** Cuántas notas encola una empresa por pasada: el resto va en la siguiente. */
export const NOTAS_POR_EMPRESA_Y_PASADA = 25;

export const claveDelTrabajoDeNota = (comprobante: string): string =>
  `cuenta_corriente.aplicar_nota:${comprobante}`;

/** Cuántas notas se piden por página y cuántas páginas como máximo por empresa y pasada (2000 notas): un tope para que una empresa no acapare la pasada. */
export const NOTAS_POR_PAGINA = 100;
export const PAGINAS_MAXIMAS_POR_PASADA = 20;

/** Lo que el barrido necesita de la transacción de una empresa. */
export type TxDelBarridoDeNotas = Pick<
  TxDeApp,
  "lecturasDeNotasDeCredito" | "notasAplicadas" | "trabajos" | "facturasCargadas"
>;

/**
 * Respaldo de la aplicación junto con la carga: una nota sin marca cuya factura ya está cargada (autorizada justo mientras se cargaba) se vuelve a intentar; si no, quedaría debiéndose lo acreditado.
 */
async function suFacturaYaSeCargo(
  tx: TxDelBarridoDeNotas,
  empresa: EmpresaId,
  comprobante: string,
): Promise<boolean> {
  const asociada = (await tx.lecturasDeNotasDeCredito.deLaNota(empresa, comprobante))?.asociadoId;
  if (asociada === undefined || asociada === null) return false;
  return (await tx.facturasCargadas.deLaFactura(empresa, asociada))?.resultado === "CARGADA";
}

/**
 * El barrido de UNA empresa: recorre las notas AUTORIZADAS desde el corte, de a páginas con cursor `(creado_en, id)`, y encola una por cada nota SIN marca (hasta `NOTAS_POR_EMPRESA_Y_PASADA` nuevas). Pagina en vez de
 * mirar una sola ventana: si las notas más viejas ya están marcadas, o quedaron FALLIDAS sin marca (actor sin acceso, datos inválidos: nunca se marcan y se reintentan cada pasada sin encolarse de nuevo, la clave ya existe), no
 * tapan a las nuevas. Solo cuentan para el tope las que se encolan de verdad. Devuelve cuántas encoló.
 */
export async function barrerLasNotasDeUnaEmpresa(
  tx: TxDelBarridoDeNotas,
  empresa: EmpresaId,
  ahora: Date,
): Promise<number> {
  let nuevas = 0;
  let cursor: string | null = null;
  for (
    let pagina = 0;
    pagina < PAGINAS_MAXIMAS_POR_PASADA && nuevas < NOTAS_POR_EMPRESA_Y_PASADA;
    pagina += 1
  ) {
    const notas = await tx.lecturasDeNotasDeCredito.autorizadasDesde(
      empresa,
      CORTE_DE_NOTAS_DE_CREDITO,
      NOTAS_POR_PAGINA,
      cursor,
    );
    if (notas.length === 0) break;
    const marcadas = await tx.notasAplicadas.yaMarcadas(
      empresa,
      notas.map((n) => n.id),
    );
    for (const nota of notas) {
      if (nuevas >= NOTAS_POR_EMPRESA_Y_PASADA) break;
      if (marcadas.has(nota.id.toLowerCase())) continue;
      const trabajo = {
        empresaId: empresa,
        tipo: TRABAJO_APLICAR_NOTA_DE_CREDITO,
        datos: { comprobanteId: nota.id },
        claveDeIdempotencia: claveDelTrabajoDeNota(nota.id),
      };
      if ((await tx.trabajos.encolar(trabajo)) === "ENCOLADO") nuevas += 1;
      else if (
        (await suFacturaYaSeCargo(tx, empresa, nota.id)) &&
        (await reintentarPorDia(tx.trabajos, ahora, trabajo))
      ) {
        nuevas += 1;
      }
    }
    cursor = notas[notas.length - 1]?.cursor ?? null;
    if (notas.length < NOTAS_POR_PAGINA) break;
  }
  return nuevas;
}

/**
 * En la MISMA transacción que carga una factura a la cuenta: aplica sus notas de crédito ya autorizadas, con la función de siempre (marca única por nota: ninguna baja la deuda dos veces). Así una factura anulada o
 * acreditada antes de cargarse nunca queda debiéndose por el total.
 */
export async function aplicarNotasDeLaFacturaEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  empresa: EmpresaId,
  facturaId: string,
) {
  for (const nota of await tx.lecturasDeNotasDeCredito.autorizadasDeLaFactura(empresa, facturaId)) {
    const r = await aplicarNotaDeCreditoEnTx(tx, contexto, {
      comprobanteId: nota.id,
      ticketId: null,
      facturaId,
      nota: nota.total,
      acreditadoFirme: importeCero(ARS),
      devueltoEnCaja: importeCero(ARS),
    });
    if (!r.ok) return r;
  }
  return ok(null);
}

/** Encola la aplicación de las notas AUTORIZADAS sin marca de esas empresas. Falla (al final) si alguna empresa falló, sin datos de ninguna. */
export async function encolarNotasDeCredito(
  conexiones: Conexiones,
  empresas: readonly EmpresaId[],
  ahora: Date,
): Promise<Readonly<{ encoladas: number }>> {
  let encoladas = 0;
  const fallas: string[] = [];
  for (const empresa of empresas) {
    try {
      const r = await conexiones
        .transaccionesDeApp()
        .ejecutar({ contexto: contextoDeSistema(empresa, ahora) }, async (tx) =>
          ok(await barrerLasNotasDeUnaEmpresa(tx, empresa, ahora)),
        );
      if (r.ok) encoladas += r.valor;
      else fallas.push(r.error.tipo);
    } catch (error) {
      fallas.push(tipoDeFalla(error));
    }
  }
  if (fallas.length > 0) {
    throw new Error(
      `no se pudo encolar la aplicación de notas de crédito de ${fallas.length} de ${empresas.length} empresas (${[...new Set(fallas)].sort().join(", ")})`,
    );
  }
  return { encoladas };
}

const PENDIENTES = new Set(["PENDIENTE", "EN_VALIDACION", "INCIERTO", "CONFLICTO"]);

/**
 * El efecto del trabajo `cuenta_corriente.aplicar_nota_de_credito` (idempotente: repetirlo, o que el barrido lo encole dos veces, no duplica nada). Lee la nota con el contexto de sistema; la aplica en OTRA transacción
 * con el contexto de quien la emitió y, ANTES de leer lo acreditado y lo devuelto, toma el ticket `FOR UPDATE` (mismo orden que `devolverDinero`: ticket, ficha del cliente, libro). Una nota todavía no autorizada se
 * reintenta (el procesador espera cada vez más y tiene tope); rechazada o descartada, termina sin efecto; una persona que ya no tiene acceso deja el trabajo FALLIDO para revisión.
 */
export function crearManejadorDeAplicarNotaDeCredito(conexiones: Conexiones): ManejadorDeTrabajo {
  return async (trabajo, ahora) => {
    const empresa = trabajo.empresaId;
    const comprobante = trabajo.datos["comprobanteId"];
    if (empresa === null || typeof comprobante !== "string") {
      return { tipo: "ERROR", error: "TRABAJO_MAL_FORMADO", definitivo: true };
    }
    const empresaDelTrabajo = aEmpresaId(empresa);
    const lectura = await conexiones
      .transaccionesDeApp()
      .ejecutar({ contexto: contextoDeSistema(empresaDelTrabajo, ahora) }, async (tx) =>
        ok({
          nota: await tx.lecturasDeNotasDeCredito.deLaNota(empresaDelTrabajo, comprobante),
          marca: await marcaDeLaEmpresaEnTx(tx, empresaDelTrabajo),
        }),
      );
    if (!lectura.ok) return { tipo: "ERROR", error: lectura.error.tipo, definitivo: false };
    const { nota, marca } = lectura.valor;
    if (nota === null) return { tipo: "HECHO", nota: "NOTA_INEXISTENTE" };
    if (nota.estado === "RECHAZADO" || nota.estado === "DESCARTADO") {
      return { tipo: "HECHO", nota: "NOTA_SIN_EFECTO" };
    }
    if (PENDIENTES.has(nota.estado)) {
      return { tipo: "ERROR", error: "NOTA_TODAVIA_NO_AUTORIZADA", definitivo: false };
    }

    if (marca === null) return { tipo: "ERROR", error: "EMPRESA_SIN_MARCA", definitivo: false };
    const contexto = contextoDeTrabajoDeUnaPersona({
      empresaId: empresaDelTrabajo,
      personaId: nota.emitidaPor,
      marcaDeEntrada: marca,
      ahora,
    });
    const aplicada = await repetirSiLaNotaYaSeAplico(() =>
      conexiones.transaccionesDeApp().ejecutar({ contexto }, async (tx) => {
        // Falla cerrado: quien emitió la nota tiene que seguir siendo miembro ACTIVO de la empresa; no se inventa un actor.
        const miembro = await tx.membresias.obtener(empresaDelTrabajo, nota.emitidaPor);
        if (miembro?.activo !== true) return err("ACTOR_SIN_ACCESO" as const);
        const actual = await tx.lecturasDeNotasDeCredito.deLaNota(empresaDelTrabajo, comprobante);
        if (actual === null || actual.estado !== "AUTORIZADO") return err("NOTA_CAMBIO" as const);

        const documento =
          actual.asociadoId === null
            ? null
            : await tx.documentos.delComprobante(empresaDelTrabajo, actual.asociadoId);
        // B (DEC-CCL-022): sin ticket, la nota puede corregir una factura emitida a mano y cargada a la cuenta.
        let facturaId: string | null = null;
        if (documento === null && actual.asociadoId !== null) {
          const ruta = await rutaDeLaNotaSobreFactura(
            tx,
            contexto,
            empresaDelTrabajo,
            actual.asociadoId,
          );
          if (ruta === "PENDIENTE") return err("FACTURA_TODAVIA_NO_CARGADA" as const);
          // No se marca nada: si la factura se carga, la nota se aplica ahí.
          if (ruta === "TODAVIA_NO") return err("SIN_CARGO_TODAVIA" as const);
          if (ruta === "CARGADA") facturaId = actual.asociadoId;
        }
        let acreditadoFirme = importeCero(ARS);
        let devueltoEnCaja = importeCero(ARS);
        let facturaReemplazada = false;
        let vinculo: Readonly<{ cobranzaId: string; devolucionIds: readonly string[] }> | null =
          null;
        if (documento !== null) {
          // 1) El ticket primero (el orden de bloqueo de devolver); recién después se lee lo acreditado y lo devuelto.
          await tx.documentos.bloquearTicket(empresaDelTrabajo, documento.ticketId);
          const documentos = await tx.documentos.delTicket(empresaDelTrabajo, documento.ticketId);
          // Ya se facturó de nuevo el ticket: esta nota solo corrige su factura, no la deuda.
          facturaReemplazada = documentos.some(
            (d) => d.comprobanteId === actual.asociadoId && !d.vigente,
          );
          // O ya figura en una factura cargada a mano: tampoco toca la deuda.
          facturaReemplazada ||= await tx.cobrosEnFacturaCargada.tieneCobroVinculado(
            empresaDelTrabajo,
            documento.ticketId,
          );
          acreditadoFirme = (
            await facturacionDeComprobantes(
              tx.lecturas,
              empresaDelTrabajo,
              documentosQueCuentan(documentos).map((d) => d.comprobanteId),
              ARS,
            )
          ).acreditadoFirme;
          const cobranza = await tx.tickets.cobranzaDeTicket(empresaDelTrabajo, documento.ticketId);
          if (cobranza !== null) {
            const hecho = await devueltoDeLaCobranza(tx, empresaDelTrabajo, cobranza.id);
            devueltoEnCaja = hecho.total;
            vinculo = { cobranzaId: cobranza.id, devolucionIds: hecho.devolucionIds };
          }
        }
        const r = await aplicarNotaDeCreditoEnTx(tx, contexto, {
          comprobanteId: comprobante,
          ticketId: documento === null ? null : documento.ticketId,
          facturaId,
          facturaReemplazada,
          nota: actual.total,
          acreditadoFirme,
          devueltoEnCaja,
          vinculo,
        });
        return r.ok ? ok(r.valor) : err(r.error);
      }),
    );
    if (aplicada.ok) {
      return {
        tipo: "HECHO",
        nota: aplicada.valor.yaExistia ? "YA_APLICADA" : aplicada.valor.resultado,
      };
    }
    const motivo = typeof aplicada.error === "string" ? aplicada.error : aplicada.error.tipo;
    if (motivo === "SIN_CARGO_TODAVIA") return { tipo: "HECHO", nota: motivo };
    // Sin acceso o con datos rotos no se arregla reintentando: queda FALLIDO para que alguien lo revise.
    return {
      tipo: "ERROR",
      error: motivo,
      definitivo: motivo === "ACTOR_SIN_ACCESO" || motivo === "DATOS_INVALIDOS",
    };
  };
}
