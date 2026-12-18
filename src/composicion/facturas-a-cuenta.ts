import { REGLAS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import { valorDePerilla } from "../capacidades/planes/derechos";
import {
  cargarFacturaEnTx,
  repetirSiLaFacturaYaSeCargo,
} from "../modulos/cuenta_corriente/publico";
import { contextoDeSistema } from "../modulos/fiscal/publico";
import { empresaId as aEmpresaId, type EmpresaId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import type { ManejadorDeTrabajo } from "../puertos/cola-de-trabajos";
import type { Conexiones, TxDeApp } from "./conexiones";
import { contextoDeTrabajoDeUnaPersona } from "./contextos";
import { tipoDeFalla } from "./tipo-de-falla";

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
  contexto: ReturnType<typeof contextoDeSistema>,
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

/** Encola la carga de las facturas AUTORIZADAS sin marca de esas empresas. Falla (al final) si alguna empresa falló, sin datos de ninguna. */
export async function encolarFacturasACuenta(
  conexiones: Conexiones,
  empresas: readonly EmpresaId[],
  ahora: Date,
): Promise<Readonly<{ encoladas: number }>> {
  let encoladas = 0;
  const fallas: string[] = [];
  for (const empresa of empresas) {
    try {
      const contexto = contextoDeSistema(empresa, ahora);
      const r = await conexiones
        .transaccionesDeApp()
        .ejecutar({ contexto }, async (tx) =>
          ok(await barrerLasFacturasDeUnaEmpresa(tx, contexto, empresa)),
        );
      if (r.ok) encoladas += r.valor.encoladas;
      else fallas.push(r.error.tipo);
    } catch (error) {
      fallas.push(tipoDeFalla(error));
    }
  }
  if (fallas.length > 0) {
    throw new Error(
      `no se pudo encolar la carga de facturas a cuenta de ${fallas.length} de ${empresas.length} empresas (${[...new Set(fallas)].sort().join(", ")})`,
    );
  }
  return { encoladas };
}

const PENDIENTES = new Set(["PENDIENTE", "EN_VALIDACION", "INCIERTO", "CONFLICTO"]);

/**
 * El efecto del trabajo `cuenta_corriente.cargar_factura` (idempotente: repetirlo o encolarlo dos veces no duplica nada). Lee la factura con el contexto de sistema y la carga con el de quien la emitió, que tiene que seguir
 * siendo miembro ACTIVO (si no, `ACTOR_SIN_ACCESO` definitivo: queda FALLIDO y se cuenta aparte). Todavía no autorizada, se reintenta; rechazada/descartada, o de otro origen o sin cliente, termina sin efecto.
 * Sin cuenta habilitada o con la cuenta suspendida no se marca y se reintenta (puede habilitarse después).
 */
export function crearManejadorDeCargarFacturaACuenta(conexiones: Conexiones): ManejadorDeTrabajo {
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
        ok(await tx.lecturasDeFacturasParaCargar.deLaFactura(empresaDelTrabajo, comprobante)),
      );
    if (!lectura.ok) return { tipo: "ERROR", error: lectura.error.tipo, definitivo: false };
    const factura = lectura.valor;
    if (factura === null) return { tipo: "HECHO", nota: "FACTURA_INEXISTENTE" };
    if (factura.estado === "RECHAZADO" || factura.estado === "DESCARTADO") {
      return { tipo: "HECHO", nota: "FACTURA_SIN_EFECTO" };
    }
    if (PENDIENTES.has(factura.estado)) {
      return { tipo: "ERROR", error: "FACTURA_TODAVIA_NO_AUTORIZADA", definitivo: false };
    }
    if (factura.origenTipo !== "MANUAL" || factura.clienteId === null) {
      return { tipo: "HECHO", nota: "FACTURA_SIN_EFECTO" };
    }
    if (factura.sucursalId === null) {
      return { tipo: "ERROR", error: "FACTURA_SIN_SUCURSAL", definitivo: true };
    }
    const sucursal = factura.sucursalId;
    const clienteId = factura.clienteId;

    const contexto = contextoDeTrabajoDeUnaPersona({
      empresaId: empresaDelTrabajo,
      personaId: factura.emitidaPor,
      ahora,
    });
    const cargada = await repetirSiLaFacturaYaSeCargo(() =>
      conexiones.transaccionesDeApp().ejecutar({ contexto }, async (tx) => {
        const miembro = await tx.membresias.obtener(empresaDelTrabajo, factura.emitidaPor);
        if (miembro?.activo !== true) return err("ACTOR_SIN_ACCESO" as const);
        const actual = await tx.lecturasDeFacturasParaCargar.deLaFactura(
          empresaDelTrabajo,
          comprobante,
        );
        if (actual === null || actual.estado !== "AUTORIZADO") {
          return err("FACTURA_CAMBIO" as const);
        }
        const r = await cargarFacturaEnTx(tx, contexto, REGLAS_DE_EMPRESA, {
          comprobanteId: comprobante,
          clienteId,
          total: actual.total,
          sucursalId: sucursal,
          fechaDeEmision: actual.fecha,
          vencimientoDePago: actual.vencimientoDePago,
        });
        return r.ok ? ok(r.valor) : err(r.error);
      }),
    );
    if (cargada.ok) {
      return { tipo: "HECHO", nota: cargada.valor.yaExistia ? "YA_CARGADA" : "CARGADA" };
    }
    const motivo = typeof cargada.error === "string" ? cargada.error : cargada.error.tipo;
    return {
      tipo: "ERROR",
      error: motivo,
      definitivo:
        motivo === "ACTOR_SIN_ACCESO" ||
        motivo === "SUCURSAL_FUERA_DE_ALCANCE" ||
        motivo === "DATOS_INVALIDOS" ||
        motivo === "SIN_PERMISO",
    };
  };
}
