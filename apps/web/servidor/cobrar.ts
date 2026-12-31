import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularElTicket,
  cobrarLaVenta,
  cobroParaLaPantalla,
  papelDelTicket,
  type CobroPreparadoParaLaPantalla,
  type DependenciasDeCobrarWeb,
  type PapelDelTicketParaLaPantalla,
  type TicketAnuladoParaLaPantalla,
  type VentaCobradaParaLaPantalla,
} from "../../../src/composicion/cobrar-web";
import {
  cobrarLaMesa,
  type DependenciasDeCobrarMesaWeb,
} from "../../../src/composicion/cobrar-mesa-web";
import {
  conAvisoDeCobertura,
  type AvisoDeCoberturaParaLaPantalla,
} from "../../../src/composicion/cobertura-de-consumo-web";
import {
  conAvisoDeNegativo,
  type AvisoDeNegativoParaLaPantalla,
} from "../../../src/composicion/excepciones-de-negativo-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { sucursalDeTrabajo } from "./salon";
import {
  verLaVentaDeLaCuenta,
  type DependenciasDeVentaDeLaCuentaWeb,
  type VentaDeLaCuentaParaLaPantalla,
} from "../../../src/composicion/venta-de-la-cuenta-web";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * Las acciones de servidor para COBRAR en el mostrador y anular desde el resultado (K3 y K5). Finas, como las de facturar tickets (`facturar-tickets.ts`): resuelven
 * QUIÉN y DÓNDE actúa y llaman a `src/composicion/cobrar-web.ts`, donde se prueba todo lo demás. Ninguna decide permisos ni toca la base: cada caso de uso y
 * consulta exige los suyos adentro. La empresa y la persona salen de la sesión y LA SUCURSAL la fija el SERVIDOR (la elegida en este dispositivo, validada contra las
 * que la persona puede elegir): nunca la que diga el navegador; sin ninguna, el genérico (nunca se asume «todas»). Del pedido solo viene lo que declara
 * `entradas-de-cobrar.ts`: la clave de idempotencia y los ids de la venta los genera la pantalla una vez por intento y los repite en cada reintento.
 */

export type {
  VentaDeLaCuentaParaLaPantalla,
  PapelDelTicketParaLaPantalla,
  TicketAnuladoParaLaPantalla,
  VentaCobradaParaLaPantalla,
};

const dependencias: DependenciasDeCobrarWeb = {
  casosDeUso: web.casosDeUsoDeVentas,
  consultas: web.consultasDeVentas,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeLaVenta: DependenciasDeVentaDeLaCuentaWeb = {
  consultas: web.consultasDeVentas,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeLaMesa: DependenciasDeCobrarMesaWeb = {
  casosDeUso: web.casosDeUsoDeSalon,
  respuesta: dependenciasDeSesion.respuesta,
};

// El aviso «quedó stock en negativo en…» (DEC-STK-025): lo decide la consulta de stock con el permiso `stock.ver` de quien cobra; no cambia el cobro.
const avisoDeNegativo = { consultas: web.consultasDeStock };
// Dos avisos de la venta nueva, ninguno cambia el cobro: «sin artículo ni receta» (DEC-STK-026, gerente y administrador) y «no se descontó» (DEC-STK-030, todo el que cobra: DEC-STK-034).
const avisoDeCobertura = {
  consultas: web.consultasDeStock,
  noDescontado: web.consultaDeStockNoDescontado,
};

/** Lo que sale de cobrar: la venta y, solo para quien mira stock y si la venta es nueva, qué quedó en negativo. */
export type VentaCobradaConAvisoParaLaPantalla = VentaCobradaParaLaPantalla &
  AvisoDeNegativoParaLaPantalla &
  AvisoDeCoberturaParaLaPantalla;

const SIN_SUCURSAL = { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") } as const;

/** La sucursal con la que trabaja la persona, o el genérico si no hay ninguna. */
async function laSucursal(contexto: ContextoOperativo): Promise<Respuesta<string>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  return sucursal.dato.efectiva === "" ? SIN_SUCURSAL : { ok: true, dato: sucursal.dato.efectiva };
}

/**
 * Lo que la pantalla de venta necesita para abrir la hoja de cobro: la caja que se usa y sus opciones, o por qué no se puede cobrar (sin caja abierta, día en cierre…). Con el contexto que ya resolvió
 * la página. Es una lectura. Si una lectura falla, la hoja sale cerrada (el genérico): la venta se puede armar igual y el error inesperado ya quedó registrado con su referencia.
 */
export async function cobroDeLaPagina(
  contexto: ContextoOperativo,
): Promise<Respuesta<CobroPreparadoParaLaPantalla>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  return cobroParaLaPantalla(dependencias, contexto, sucursal.dato);
}

/** El mismo estado, para volver a preguntarlo desde la venta sin releer la página. */
export function leerElCobroDeLaVenta(): Promise<Respuesta<CobroPreparadoParaLaPantalla>> {
  return conLaEmpresa((contexto) => cobroDeLaPagina(contexto));
}

/** Cobra la venta del mostrador en un acto (idempotente por la clave de la pantalla). */
export function cobrarLaVentaDelMostrador(
  pedido: unknown,
): Promise<Respuesta<VentaCobradaConAvisoParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return conAvisoDeCobertura(
      avisoDeCobertura,
      contexto,
      await conAvisoDeNegativo(
        avisoDeNegativo,
        contexto,
        await cobrarLaVenta(dependencias, contexto, sucursal.dato, pedido),
      ),
    );
  });
}

/**
 * Cobra LA MESA (SAL-D): la cuenta que ya existe, en un acto y con la mesa libre al final (idempotente por la clave de la pantalla). La sucursal la fija el servidor (la de trabajo, validada contra el alcance); sin ninguna, el
 * genérico. El permiso lo exige el caso de uso adentro (`cuentas.cerrar`, `tickets.cobrar` y `cuentas.anular`).
 */
export function cobrarLaMesaDelSalon(
  pedido: unknown,
): Promise<Respuesta<VentaCobradaConAvisoParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    return conAvisoDeCobertura(
      avisoDeCobertura,
      contexto,
      await conAvisoDeNegativo(
        avisoDeNegativo,
        contexto,
        await cobrarLaMesa(dependenciasDeLaMesa, contexto, sucursal.dato, pedido),
      ),
    );
  });
}

/** Anula el ticket recién cobrado con el ejemplar del resultado, un motivo y la clave de la pantalla. La sucursal la fija el servidor (la de trabajo): un ticket de otra es el genérico. */
export function anularElTicketDelMostrador(
  pedido: unknown,
): Promise<Respuesta<TicketAnuladoParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    const anulado = await anularElTicket(dependencias, contexto, sucursal.dato, pedido);
    if (anulado.ok) return anulado;
    // Sin permiso se dice cuál falta (DEC-PAN-138). En el orden en que el caso de uso los pide.
    return {
      ok: false,
      error: await errorConElPermisoQueFalta(contexto, anulado.error, [
        "tickets.corregir",
        "devoluciones.registrar",
        "consumos.anular",
        "comprobantes.ver",
      ]),
    };
  });
}

/** El papel del ticket recién cobrado para imprimirlo (lectura). No pide sucursal: la consulta valida la del ticket contra el alcance de la persona. */
export function papelDelTicketDelMostrador(
  pedido: unknown,
): Promise<Respuesta<PapelDelTicketParaLaPantalla>> {
  return conLaEmpresa((contexto) => papelDelTicket(dependencias, contexto, pedido));
}

/** «¿Entró el cobro de esta cuenta?»: lo que pregunta la pantalla de cobro al recargarse. Lectura; la sucursal la fija el servidor. */
export function laVentaDeLaCuenta(
  pedido: unknown,
): Promise<Respuesta<VentaDeLaCuentaParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return verLaVentaDeLaCuenta(dependenciasDeLaVenta, contexto, sucursal.dato, pedido);
  });
}
