import "server-only";
import { buscarClientesDelDirectorio } from "./directorio";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import { aRespuestaDeExcepcion } from "../../../src/composicion/a-respuesta";
import { logoDeImpresion, type FormatoDelLogo } from "../../../src/composicion/logo-de-impresion";
import {
  cambiarAmbienteDePuntoDeVenta,
  clavesDeLaValidacionInicial,
  descartarComprobante,
  emitirFactura,
  emitirNotaDeCredito,
  emitirNotaDeDebito,
  listarComprobantes,
  listarPuntosDeVentaDeLaSucursal,
  reintentarComprobante,
  resincronizarSerie,
  verComprobante,
  type DetalleParaLaPantalla,
} from "../../../src/composicion/facturacion-web";
import { listarComprobantesDeUnCliente } from "../../../src/composicion/comprobantes-de-un-cliente-web";
import { diagnosticarActivacion } from "../../../src/composicion/activar-facturacion-web";
import {
  discriminaIvaAlEmitir,
  listarPuntosDeVentaParaEmitir,
  type DiscriminaIvaParaLaPantalla,
  type PuntosDeVentaParaEmitirEnLaPantalla,
} from "../../../src/composicion/lecturas-para-emitir-web";
import { traerDesdeArca } from "../../../src/composicion/traer-desde-arca-web";
import {
  verModeloDeImpresion,
  type DependenciasDeImpresion,
  type ModeloDeImpresionParaLaPantalla,
} from "../../../src/composicion/modelo-de-impresion-web";
import {
  comprobanteId,
  type PaginaDeComprobantes,
  type PaginaDeComprobantesDeUnCliente,
} from "../../../src/modulos/fiscal/publico";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { sucursalId } from "../../../src/primitivas/identificadores/marca";
import {
  RUTA_DEL_LISTADO,
  type PuntoDeVentaParaMostrar,
} from "../ui/plantillas/facturacion/filtros-del-listado";
import { HREFS_DE_PANTALLAS_DEL_MENU } from "../ui/navegacion/menu";
import { rutaTrasCambiarDeSucursal, rutasConocidas } from "../ui/navegacion/ruta-de-retorno";
import { type ResultadoDeAccion } from "./acciones";
import { conLaEmpresa } from "./con-la-empresa";
import { web } from "./composicion";
import { COOKIE_DE_SUCURSAL, OPCIONES_DE_COOKIE_DE_SUCURSAL } from "./cookies";
import { despacharPorClavesDespuesDeConfirmar } from "./despacho-inmediato";
import { intentarElEnvio } from "./intento-de-un-comprobante";
import { dependenciasDeSesion } from "./sesion";
import {
  elegidaEntre,
  sucursalDelPedido,
  sucursalesParaElegir,
  type SucursalParaElegir,
} from "./sucursal-elegida";

/**
 * Las acciones de servidor del facturador (H7 facturación): emitir una factura, una nota de crédito o de débito,
 * descartar, reintentar, resincronizar una serie, cambiar el ambiente de un punto de venta, y listar y ver
 * comprobantes. Finas a propósito (ADR-015, punto 2): solo resuelven DÓNDE y QUIÉN actúa y llaman a
 * `src/composicion/facturacion-web.ts`, donde se prueba. Ninguna decide reglas ni permisos (los exige cada caso de uso).
 * Cada una:
 *  - vuelve a resolver la puerta (solo corre en un host de aplicación) y rechaza un pedido de OTRO origen (P-7), sin
 *    ejecutar nada: es `SIN_PERMISO`;
 *  - toma persona, empresa y marca de la SESIÓN, el host y la cookie `pd_empresa` validada contra las empresas de la
 *    persona en esta marca; el navegador no puede traer otras (ni `empresaId`, `emisorId` ni ambiente de emisión);
 *  - sin sesión: `SESION_VENCIDA`; sin una empresa elegida: `SIN_PERMISO`; y
 *  - se repite sin duplicar: emitir con la misma clave da el mismo comprobante (`yaExistia`).
 * Quien emite, reintenta o resincroniza pide además el intento inmediato (ADR-007); si no llega, lo levanta el cron.
 */

const dependencias: DependenciasDeImpresion = {
  casosDeUso: web.casosDeUsoDeFacturacion,
  consultas: web.consultasDeFacturacion,
  respuesta: dependenciasDeSesion.respuesta,
  // El logo de la hoja impresa: el traedor seguro y la memoria de logos de la carta (una sola de cada una por instancia).
  logoDeImpresion: (empresa, logoUrl, formato) =>
    logoUrl === null
      ? Promise.resolve(null)
      : logoDeImpresion(
          {
            traedor: web.imagenesExternas(),
            memoria: web.memoriaDeLogos(),
            registrar: dependenciasDeSesion.respuesta.registrar,
          },
          empresa,
          logoUrl,
          formato,
        ),
};

/** Pide el intento inmediato de un comprobante recién emitido, sin esperar ni cambiar lo que ve la persona. Exportada: facturar un ticket emite igual. */
export function conIntentoInmediato<D extends Readonly<{ comprobanteId: string | null }>>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<D>,
): Respuesta<D> {
  // Sin comprobante (la seña cubrió todo) no hay nada que mandar a ARCA.
  if (respuesta.ok && respuesta.dato.comprobanteId !== null) {
    despacharPorClavesDespuesDeConfirmar(
      contexto.empresaId,
      clavesDeLaValidacionInicial(comprobanteId(respuesta.dato.comprobanteId)),
    );
  }
  return respuesta;
}

export function emitirLaFactura(entrada: unknown) {
  return conLaEmpresa(async (contexto) =>
    conIntentoInmediato(contexto, await emitirFactura(dependencias, contexto, entrada)),
  );
}

export function emitirLaNotaDeCredito(entrada: unknown) {
  return conLaEmpresa(async (contexto) => {
    const emitida = await emitirNotaDeCredito(dependencias, contexto, entrada);
    if (emitida.ok) return conIntentoInmediato(contexto, emitida);
    // Sin permiso se dice cuál falta (DEC-PAN-138).
    return {
      ok: false,
      error: await errorConElPermisoQueFalta(contexto, emitida.error, [
        "notas_de_credito.emitir",
        "comprobantes.ver",
      ]),
    } as const;
  });
}

export function emitirLaNotaDeDebito(entrada: unknown) {
  return conLaEmpresa(async (contexto) =>
    conIntentoInmediato(contexto, await emitirNotaDeDebito(dependencias, contexto, entrada)),
  );
}

export function descartarElComprobante(entrada: unknown) {
  return conLaEmpresa((contexto) => descartarComprobante(dependencias, contexto, entrada));
}

export function reintentarElComprobante(entrada: unknown) {
  return conLaEmpresa(async (contexto) =>
    intentarElEnvio(
      contexto,
      await reintentarComprobante(dependencias, contexto, entrada),
      (entrada as { comprobanteId?: unknown } | null)?.comprobanteId,
    ),
  );
}

export function resincronizarLaSerie(entrada: unknown, comprobante?: unknown) {
  return conLaEmpresa(async (contexto) =>
    intentarElEnvio(
      contexto,
      await resincronizarSerie(dependencias, contexto, entrada),
      comprobante,
    ),
  );
}

export function cambiarElAmbiente(entrada: unknown) {
  return conLaEmpresa((contexto) => cambiarAmbienteDePuntoDeVenta(dependencias, contexto, entrada));
}

/**
 * «Traer desde ARCA» (DEC-FIS-050): los puntos de venta de ARCA que el emisor no tiene todavía, solo lectura. La corre la página del servidor al abrirse; el
 * `emisorId` sale del estado de la configuración fiscal y el servidor valida permiso y empresa.
 */
export function traerLosPuntosDeVentaDeArca(contexto: ContextoOperativo, entrada: unknown) {
  return traerDesdeArca(dependencias, contexto, entrada);
}

/**
 * «Activar facturación» (DEC-FIS-049): los tres pasos de un punto de venta de pruebas, solo lectura. La corre la página del servidor al
 * abrirse (no una acción del navegador): el id del punto de venta sale de la dirección y el servidor valida permiso y empresa.
 */
export function diagnosticarLaActivacion(contexto: ContextoOperativo, entrada: unknown) {
  return diagnosticarActivacion(dependencias, contexto, entrada);
}

/**
 * El listado de la sucursal que la persona eligió (D-34). La elección la guarda y valida el servidor (`sucursal-elegida.ts`); la
 * consulta la verifica de nuevo. Sin elegir y con varias sucursales para elegir responde `FISCAL_SUCURSAL_NO_ELEGIDA`; con una sola
 * abierta, el servidor la toma sola. Nunca lista todas.
 */
export function listarLosComprobantes(entrada?: unknown) {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    return listarComprobantes(dependencias, contexto, sucursal.dato.elegida, entrada);
  });
}

/**
 * Los comprobantes de UN cliente en todas las sucursales que la persona ve (`comprobantes.ver`). La corre la página del servidor al abrirse, con el contexto que ya resolvió:
 * el cliente sale de la dirección y la consulta valida el permiso, la empresa y las sucursales del alcance; el navegador no manda ninguna sucursal. Una excepción sale como respuesta de error con referencia.
 */
export async function cargarLosComprobantesDeUnCliente(
  contexto: ContextoOperativo,
  entrada: unknown,
): Promise<Respuesta<PaginaDeComprobantesDeUnCliente>> {
  try {
    return await listarComprobantesDeUnCliente(dependencias, contexto, entrada);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, dependenciasDeSesion.respuesta);
  }
}

/** Lo que la pantalla del listado necesita de una sola vez: las sucursales, cuál se usa, los puntos de venta y la página. */
export type ListadoCargado = Readonly<{
  sucursales: readonly SucursalParaElegir[];
  /** La sucursal con la que trabaja el listado; `""` si todavía no hay una. */
  efectiva: string;
  /** Todos los de la sucursal (activos, dados de baja y nuevos sin uso: D-58, D-60), de menor a mayor número; `[]` si no se pudieron pedir. */
  puntosDeVenta: readonly PuntoDeVentaParaMostrar[];
  pagina: Respuesta<PaginaDeComprobantes>;
}>;

/**
 * Carga el listado de la pantalla con el contexto que ya resolvió la página (sin volver a resolver la empresa). Pide en orden:
 * las sucursales y la elegida; los puntos de venta de esa sucursal (con la MISMA `elegida` que el listado: la consulta aplica la
 * misma regla y verifica el alcance); y, con los puntos de venta ya conocidos, la página (`armarEntrada` recibe los números para descartar un filtro de punto de venta ajeno a la sucursal).
 * Si la sucursal no se puede resolver, la página trae el error del servidor (`FISCAL_SUCURSAL_NO_ELEGIDA` o fuera de alcance) y la
 * pantalla muestra igual el selector. Si los puntos de venta no se pueden pedir (el mismo error u otro), la lista va vacía: sin
 * selector «Punto de venta», como sin sucursal; la página, que se pide aparte, dice su propio error.
 */
export async function cargarElListado(
  contexto: ContextoOperativo,
  armarEntrada: (puntosDeVenta: readonly number[]) => unknown,
): Promise<ListadoCargado> {
  try {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return { sucursales: [], efectiva: "", puntosDeVenta: [], pagina: sucursal };
    const { elegibles, elegida, efectiva } = sucursal.dato;
    const delServidor = await listarPuntosDeVentaDeLaSucursal(dependencias, contexto, elegida);
    const puntosDeVenta: readonly PuntoDeVentaParaMostrar[] = delServidor.ok
      ? delServidor.dato.items
      : [];
    return {
      sucursales: elegibles,
      efectiva,
      puntosDeVenta,
      pagina: await listarComprobantes(
        dependencias,
        contexto,
        elegida,
        armarEntrada(puntosDeVenta.map((p) => p.numero)),
      ),
    };
  } catch (excepcion) {
    return {
      sucursales: [],
      efectiva: "",
      puntosDeVenta: [],
      pagina: aRespuestaDeExcepcion(excepcion, dependenciasDeSesion.respuesta),
    };
  }
}

/**
 * Si la empresa discrimina IVA, para que el paso de renglones de Emitir sepa si pide la alícuota (D-86; `comprobantes.emitir_manual`).
 * Con el contexto que ya resolvió la página. Devuelve un sí o un no: ningún dato fiscal más.
 */
export function discriminaIvaParaEmitir(
  contexto: ContextoOperativo,
): Promise<Respuesta<DiscriminaIvaParaLaPantalla>> {
  return discriminaIvaAlEmitir(dependencias, contexto);
}

/**
 * Los puntos de venta activos de la sucursal de la persona, para elegir con cuál emitir (D-6 y D-86; `comprobantes.emitir_manual`).
 * La sucursal sale de la cookie que valida el servidor (`sucursal-elegida.ts`), nunca del pedido del navegador, y la consulta la
 * verifica otra vez contra el alcance de la persona dentro de su transacción. Sin elegir y con varias a elegir responde
 * `FISCAL_SUCURSAL_NO_ELEGIDA`; con una sola abierta, el servidor la toma sola; una cerrada no ofrece ninguno (D-50).
 */
export async function puntosDeVentaParaEmitir(
  contexto: ContextoOperativo,
): Promise<Respuesta<PuntosDeVentaParaEmitirEnLaPantalla>> {
  try {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    return await listarPuntosDeVentaParaEmitir(dependencias, contexto, sucursal.dato.elegida);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, dependenciasDeSesion.respuesta);
  }
}

/**
 * Los puntos de venta activos de UNA sucursal dada (la de un ticket que se va a facturar), para elegir con cuál emitir. La sucursal sale del
 * ticket guardado que leyó el servidor, nunca del navegador, y la consulta la verifica contra el alcance de la persona antes de leer nada.
 */
export async function puntosDeVentaParaEmitirDe(
  contexto: ContextoOperativo,
  sucursal: string,
): Promise<Respuesta<PuntosDeVentaParaEmitirEnLaPantalla>> {
  try {
    return await listarPuntosDeVentaParaEmitir(dependencias, contexto, sucursalId(sucursal));
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, dependenciasDeSesion.respuesta);
  }
}

/** Guarda la sucursal elegida, pero solo si es una de las que la persona puede elegir. */
function fijarLaSucursal(datos: FormData): Promise<Respuesta<null>> {
  return conLaEmpresa(async (contexto) => {
    const lista = await sucursalesParaElegir(contexto);
    if (!lista.ok) return lista;
    const valor = datos.get("sucursalId");
    // No eligió (el campo falta o viene en blanco): se lo dice como tal, no como un problema de permisos.
    if (typeof valor !== "string" || valor === "") {
      return { ok: false, error: errorDeCodigo("FISCAL_SUCURSAL_NO_ELEGIDA") } as const;
    }
    const elegida = elegidaEntre(valor, lista.dato);
    if (elegida === null) {
      return { ok: false, error: errorDeCodigo("FISCAL_SUCURSAL_FUERA_DE_ALCANCE") } as const;
    }
    (await cookies()).set(COOKIE_DE_SUCURSAL, elegida, OPCIONES_DE_COOKIE_DE_SUCURSAL);
    return { ok: true, dato: null } as const;
  });
}

/**
 * «Ver comprobantes» de la sucursal elegida (D-34): guarda la elección en la cookie (abiertas o cerradas, D-37) y vuelve al listado
 * sin filtros (los puntos de venta son de la sucursal anterior). Enviar sin elegir ninguna es `FISCAL_SUCURSAL_NO_ELEGIDA`; una sucursal
 * que no es de las que la persona puede elegir, o un valor que no es una sucursal, es `FISCAL_SUCURSAL_FUERA_DE_ALCANCE`. Ninguna escribe nada. Se repite sin duplicar: elegir la misma
 * otra vez deja la misma cookie.
 */
export async function elegirLaSucursal(datos: FormData): Promise<ResultadoDeAccion> {
  const resultado = await fijarLaSucursal(datos);
  if (!resultado.ok) return { error: resultado.error };
  redirect(RUTA_DEL_LISTADO);
}

/**
 * «Continuar» de la pantalla «Elegir sucursal» al ingresar (dueño, 2026-11-05): la misma validación y la misma cookie que
 * `elegirLaSucursal` (`fijarLaSucursal`), pero vuelve al Inicio. Los errores salen por el camino común; no escribe nada si falla.
 */
export async function elegirLaSucursalAlIngresar(datos: FormData): Promise<ResultadoDeAccion> {
  const resultado = await fijarLaSucursal(datos);
  if (!resultado.ok) return { error: resultado.error };
  redirect("/");
}

/**
 * La sucursal elegida DESDE LA BARRA de arriba (dueño, 02/12/2026, maqueta «Sucursal en la barra»): la misma validación y la misma cookie que `elegirLaSucursal` (`fijarLaSucursal`) y se
 * vuelve a donde se estaba. La dirección de retorno la manda el navegador (`volverA`), así que no se usa tal cual: `rutaTrasCambiarDeSucursal` solo devuelve una pantalla conocida del menú, la lista de
 * su área si estaba en un detalle, o el Inicio. Elegir la misma dos veces deja la misma cookie y vuelve al mismo lugar; una sucursal fuera del alcance es `FISCAL_SUCURSAL_FUERA_DE_ALCANCE` y no escribe nada.
 */
export async function elegirLaSucursalYVolver(datos: FormData): Promise<ResultadoDeAccion> {
  const resultado = await fijarLaSucursal(datos);
  if (!resultado.ok) return { error: resultado.error };
  redirect(rutaTrasCambiarDeSucursal(datos.get("volverA"), RUTAS_CONOCIDAS_DEL_MENU));
}

export function verElComprobante(entrada: unknown): Promise<Respuesta<DetalleParaLaPantalla>> {
  return conLaEmpresa((contexto) => verComprobante(dependencias, contexto, entrada));
}

/** Las pantallas del menú (sin consulta) más las fijas: a dónde puede volver quien cambia de sucursal desde la barra. */
const RUTAS_CONOCIDAS_DEL_MENU = rutasConocidas([
  "/cuenta",
  "/empresa",
  ...HREFS_DE_PANTALLAS_DEL_MENU,
]);

/** Primera versión de representación que dibuja la vista (la 1 no trae el modo de precio). */
const VERSION_MINIMA_QUE_SE_IMPRIME = 2;

/** El modelo de impresión que recibe la ruta: lo reexporta el servidor para que las pantallas no importen la composición. */
export type { ModeloDeImpresionParaLaPantalla };

/**
 * El modelo de impresión de un comprobante Autorizado, con el QR ya dibujado (D-97). Como `verElComprobante`: solo el id viene del
 * pedido; la empresa, el permiso (`comprobantes.ver`) y la versión de representación (la sella el comprobante) las decide el servidor.
 * La vista imprime desde la versión 2: un modelo de versión 1 no trae `modoDePrecio` y una A sellada en 1 pudo ser IVA discriminado,
 * así que se rechaza con el error genérico y su referencia (sin texto nuevo) en vez de rotular el precio por suposición.
 * Previene: «Precio con IVA» sobre un precio sin IVA. Chequeo: `test/web/servidor-modelo-de-impresion.test.ts`.
 */
export function verElModeloDeImpresion(
  entrada: unknown,
  formato: FormatoDelLogo = "PANTALLA",
): Promise<Respuesta<ModeloDeImpresionParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const respuesta = await verModeloDeImpresion(dependencias, contexto, entrada, formato);
    if (
      respuesta.ok &&
      respuesta.dato.modelo.versionDeRepresentacion < VERSION_MINIMA_QUE_SE_IMPRIME
    ) {
      return aRespuestaDeExcepcion(
        new Error("El modelo de impresión es de una versión que la vista no imprime"),
        dependenciasDeSesion.respuesta,
      );
    }
    return respuesta;
  });
}

/** El buscador de «Emitir» a cuenta corriente: los clientes activos del directorio (`directorio.ts`). */
export async function buscarClientesParaFacturar(escrito: string) {
  return buscarClientesDelDirectorio(escrito);
}

/** Si la empresa carga sola las facturas a cuenta; si no, «Emitir» no ofrece cuenta ni importe. */
export function seCarganLasFacturasACuenta(contexto: ContextoOperativo): Promise<boolean> {
  return web.cargaDeFacturas().seCargan(contexto);
}
