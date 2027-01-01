import { CONTROL_DE_FACTURA_SIN_CARGAR } from "../capacidades/controles/excepcion-de-factura-sin-cargar";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { TrabajoEncolado } from "../puertos/trabajos";
import { corteDeFacturas } from "./corte-de-facturas";
import { corteDeLaCarga } from "./corte-de-la-carga";
import type { TxDeApp } from "./conexiones";

/**
 * A (dueño, 18/12/2026, «Un cargo en cuenta corriente»; DEC-CCL-021): una factura AUTORIZADA, hecha a mano o de una estadía (0276), a cuenta corriente y a un cliente del directorio con cuenta habilitada deja un cargo en su cuenta. Mismo diseño que las notas de
 * crédito (DEC-CCL-020): el BARRIDO del cron encola una tarea por factura (clave determinista) y el MANEJADOR la carga en una transacción propia con el contexto de la persona que la emitió; nada corre dentro de la autorización fiscal.
 * Nace APAGADO: cada empresa lo enciende con la perilla `cargar_facturas_a_cuenta` y fija desde cuándo con `corte_de_cargo_de_facturas` (AAAAMMDD); las facturas anteriores al corte NO se cargan solas (regularizarlas cambia saldos reales).
 */
export { corteDeFacturas, corteDeLaCarga };
export const TRABAJO_CARGAR_FACTURA_A_CUENTA = "cuenta_corriente.cargar_factura";
/** Cuántas facturas encola una empresa por pasada: el resto va en la siguiente. */
export const FACTURAS_POR_EMPRESA_Y_PASADA = 25;
export const FACTURAS_POR_PAGINA = 100;
export const PAGINAS_MAXIMAS_POR_PASADA = 20;

export const claveDelTrabajoDeFactura = (comprobante: string): string =>
  `cuenta_corriente.cargar_factura:${comprobante}`;

/** La clave de un reintento: lleva el día civil de Argentina, así hay a lo sumo uno por factura y por día. */
export const claveDelReintentoDeFactura = (comprobante: string, dia: string): string =>
  `${claveDelTrabajoDeFactura(comprobante)}:reintento:${dia}`;

/** Los trabajos de carga de la empresa, agrupados por comprobante. */
async function trabajosPorFactura(
  tx: TxDelBarridoDeFacturas,
  empresa: EmpresaId,
): Promise<ReadonlyMap<string, readonly TrabajoEncolado[]>> {
  const grupos = new Map<string, TrabajoEncolado[]>();
  for (const t of await tx.trabajos.conPrefijo(empresa, `${TRABAJO_CARGAR_FACTURA_A_CUENTA}:`)) {
    const comprobante = (t.claveDeIdempotencia.split(":")[1] ?? "").toLowerCase();
    const grupo = grupos.get(comprobante);
    if (grupo === undefined) grupos.set(comprobante, [t]);
    else grupo.push(t);
  }
  return grupos;
}

/** Lo que el barrido necesita de la transacción de una empresa. */
export type TxDelBarridoDeFacturas = Pick<
  TxDeApp,
  | "lecturasDeFacturasParaCargar"
  | "facturasCargadas"
  | "trabajos"
  | "derechos"
  | "constancias"
  | "auditoria"
>;

/** El resultado del barrido de una empresa: lo encolado y, aparte y sin datos personales, lo que hoy no se puede cargar. */
export type ResultadoDelBarridoDeFacturas = Readonly<{ encoladas: number; apagada: boolean }>;

/** Deja UNA excepción por factura para «Para revisar». Dos barridos a la vez no la duplican: solo llega quien encoló el reintento. */
async function asentarSinCargar(
  tx: TxDelBarridoDeFacturas,
  empresa: EmpresaId,
  comprobante: string,
): Promise<void> {
  const previas = await tx.constancias.deLaEntidad(
    empresa,
    "CONTROL_EXCEPCION",
    "comprobante",
    comprobante,
    new Date(0),
  );
  if (previas.some((d) => d["control"] === CONTROL_DE_FACTURA_SIN_CARGAR)) return;
  await tx.auditoria.registrar({
    empresaId: empresa,
    actorPersonaId: null,
    accion: "CONTROL_EXCEPCION",
    entidad: "comprobante",
    entidadId: comprobante,
    despues: { control: CONTROL_DE_FACTURA_SIN_CARGAR },
  });
}

/**
 * El barrido de UNA empresa (ver arriba). Con la perilla apagada o sin corte no marca ni encola nada.
 * Una factura sin marca cuyos trabajos quedaron TODOS fallidos se vuelve a encolar una vez por día (SUPUESTO (DEC-CCL-063): cualquier causa; el primero puede ser el mismo día de la falla). La carga vuelve a pasar por todos sus controles.
 * Nuevas y reintentos tienen tope aparte, para que lo que sigue sin poder cargarse no demore a las facturas nuevas.
 * Previene: habilitar la cuenta o devolver el permiso después de agotados los intentos y que la factura no se cargue nunca. Chequeo: `test/integracion/cuenta-corriente-reintento-diario-casos.ts`.
 */
export async function barrerLasFacturasDeUnaEmpresa(
  tx: TxDelBarridoDeFacturas,
  contexto: ContextoOperativo,
  empresa: EmpresaId,
): Promise<ResultadoDelBarridoDeFacturas> {
  const corte = corteDeLaCarga(await tx.derechos.deLaEmpresa(contexto));
  if (corte === null) return { encoladas: 0, apagada: true };
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new RangeError(`el barrido no tiene fecha: ${hoy.error}`);
  let previos: ReadonlyMap<string, readonly TrabajoEncolado[]> | null = null;
  let nuevas = 0;
  let reintentos = 0;
  let cursor: string | null = null;
  for (
    let pagina = 0;
    pagina < PAGINAS_MAXIMAS_POR_PASADA && nuevas < FACTURAS_POR_EMPRESA_Y_PASADA;
    pagina += 1
  ) {
    const facturas = await tx.lecturasDeFacturasParaCargar.autorizadasParaCargarDesde(
      empresa,
      corte,
      FACTURAS_POR_PAGINA,
      cursor,
    );
    if (facturas.length === 0) break;
    const marcadas = await tx.facturasCargadas.yaMarcadas(
      empresa,
      facturas.map((f) => f.id),
    );
    for (const factura of facturas) {
      if (nuevas >= FACTURAS_POR_EMPRESA_Y_PASADA) break;
      if (marcadas.has(factura.id.toLowerCase())) continue;
      const trabajo = {
        empresaId: empresa,
        tipo: TRABAJO_CARGAR_FACTURA_A_CUENTA,
        datos: { comprobanteId: factura.id },
      };
      const encolado = await tx.trabajos.encolar({
        ...trabajo,
        claveDeIdempotencia: claveDelTrabajoDeFactura(factura.id),
      });
      if (encolado === "ENCOLADO") {
        nuevas += 1;
        continue;
      }
      if (reintentos >= FACTURAS_POR_EMPRESA_Y_PASADA) continue;
      previos ??= await trabajosPorFactura(tx, empresa);
      // Con uno vivo o terminado no se reintenta.
      if (previos.get(factura.id.toLowerCase())?.every((t) => t.estado === "FALLIDO") !== true) {
        continue;
      }
      const reintento = await tx.trabajos.encolar({
        ...trabajo,
        claveDeIdempotencia: claveDelReintentoDeFactura(factura.id, hoy.valor),
      });
      if (reintento === "ENCOLADO") {
        reintentos += 1;
        await asentarSinCargar(tx, empresa, factura.id);
      }
    }
    cursor = facturas[facturas.length - 1]?.cursor ?? null;
    if (facturas.length < FACTURAS_POR_PAGINA) break;
  }
  return { encoladas: nuevas + reintentos, apagada: false };
}
