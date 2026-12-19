import { valorDePerilla } from "../capacidades/planes/derechos";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import type { TxDeApp } from "./conexiones";

/**
 * A (dueño, 18/12/2026, «Un cargo en cuenta corriente»; DEC-CCL-021): una factura emitida a mano, AUTORIZADA, a un cliente del directorio con cuenta habilitada deja un cargo en su cuenta corriente. Mismo diseño que las notas de
 * crédito (DEC-CCL-020): el BARRIDO del cron encola una tarea por factura (clave determinista) y el MANEJADOR la carga en una transacción propia con el contexto de la persona que la emitió; nada corre dentro de la autorización fiscal.
 * Nace APAGADO: cada empresa lo enciende con la perilla `cargar_facturas_a_cuenta` y fija desde cuándo con `corte_de_cargo_de_facturas` (AAAAMMDD); las facturas anteriores al corte NO se cargan solas (regularizarlas cambia saldos reales).
 */
export const TRABAJO_CARGAR_FACTURA_A_CUENTA = "cuenta_corriente.cargar_factura";
/** Cuántas facturas encola una empresa por pasada: el resto va en la siguiente. */
export const FACTURAS_POR_EMPRESA_Y_PASADA = 25;
export const FACTURAS_POR_PAGINA = 100;
export const PAGINAS_MAXIMAS_POR_PASADA = 20;

export const claveDelTrabajoDeFactura = (comprobante: string): string =>
  `cuenta_corriente.cargar_factura:${comprobante}`;

/** Lo que el barrido necesita de la transacción de una empresa. */
export type TxDelBarridoDeFacturas = Pick<
  TxDeApp,
  "lecturasDeFacturasParaCargar" | "facturasCargadas" | "trabajos" | "derechos"
>;

/** El resultado del barrido de una empresa: lo encolado y, aparte y sin datos personales, lo que hoy no se puede cargar. */
export type ResultadoDelBarridoDeFacturas = Readonly<{ encoladas: number; apagada: boolean }>;

/** El corte AAAAMMDD de la perilla como instante (00:00 de Argentina, UTC-3); `null` si la perilla no lo fija (0, ILIMITADO o una fecha que no existe): sin corte no se carga nada. */
export function corteDeFacturas(valor: number | "ILIMITADO"): Date | null {
  if (valor === "ILIMITADO" || !Number.isInteger(valor) || valor < 10_000_101) return null;
  const t = String(valor);
  if (t.length !== 8) return null;
  const fecha = fechaCivilDesdeTexto(`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`);
  if (!fecha.ok) return null;
  return new Date(`${fecha.valor}T03:00:00.000Z`);
}

/** El barrido de UNA empresa (ver arriba). Con la perilla apagada o sin corte no marca ni encola nada. */
export async function barrerLasFacturasDeUnaEmpresa(
  tx: TxDelBarridoDeFacturas,
  contexto: ContextoOperativo,
  empresa: EmpresaId,
): Promise<ResultadoDelBarridoDeFacturas> {
  const derechos = await tx.derechos.deLaEmpresa(contexto);
  const encendida = valorDePerilla(derechos, "cargar_facturas_a_cuenta");
  const corteBruto = valorDePerilla(derechos, "corte_de_cargo_de_facturas");
  if (encendida.tipo !== "INTERRUPTOR" || !encendida.encendida || corteBruto.tipo !== "LIMITE") {
    return { encoladas: 0, apagada: true };
  }
  const corte = corteDeFacturas(corteBruto.limite);
  if (corte === null) return { encoladas: 0, apagada: true };
  let nuevas = 0;
  let cursor: string | null = null;
  for (
    let pagina = 0;
    pagina < PAGINAS_MAXIMAS_POR_PASADA && nuevas < FACTURAS_POR_EMPRESA_Y_PASADA;
    pagina += 1
  ) {
    const facturas = await tx.lecturasDeFacturasParaCargar.autorizadasManualesDesde(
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
      const encolado = await tx.trabajos.encolar({
        empresaId: empresa,
        tipo: TRABAJO_CARGAR_FACTURA_A_CUENTA,
        datos: { comprobanteId: factura.id },
        claveDeIdempotencia: claveDelTrabajoDeFactura(factura.id),
      });
      if (encolado === "ENCOLADO") nuevas += 1;
    }
    cursor = facturas[facturas.length - 1]?.cursor ?? null;
    if (facturas.length < FACTURAS_POR_PAGINA) break;
  }
  return { encoladas: nuevas, apagada: false };
}
