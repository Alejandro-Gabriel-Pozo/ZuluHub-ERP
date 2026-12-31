import { qrComoSvg, qrConLogoComoSvg } from "../adaptadores/qr/qr-svg";
import { direccionCanonica } from "../capacidades/activos/direccion-externa";
import type { MemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  ConsultasDeCatalogo,
  RedesDeCarta,
  VistaDeCartaPublica,
} from "../modulos/catalogo/publico";
import type { ConsultasDePortal } from "../modulos/portal/publico";
import type { CasosDeUsoDeCarta } from "../modulos/vidriera/publico";
import { err } from "../primitivas/resultado/resultado";
import type { ImagenesExternas } from "../puertos/imagenes-externas";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import { logoParaElQr } from "./logo-para-el-qr";
import {
  leerElPedidoDeCambiarElEstadoDeLaCarta,
  leerElPedidoDeGuardarLaCarta,
} from "./entradas-de-carta-en-linea";
import { rutaPublicaDeLaCarta } from "../capacidades/experiencia/vidriera/ruta-publica";

/**
 * La pantalla «Carta en línea» (C1; maqueta aprobada `carta-en-linea.html`, filas 60 y 70 de `decisiones-del-dueno-2026-11.md`): ver la carta de UNA sucursal (sus textos, su estado,
 * su dirección pública, el QR y cuántos productos salen), guardar sus textos, ponerla en línea y sacarla. Vive acá, y no en `apps/web`, para probarse con la base real sin
 * levantar Next (igual que `secciones-web.ts`). El servidor que decide ya existía: `guardarCartaPublica` y `verCartaPublica`; acá no hay ninguna regla de negocio nueva.
 *
 * Reglas que cumple (cada una con su prueba en `carta-en-linea-web.test.ts` y `test/integracion/carta-en-linea-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver exige `vidrieras.ver`; guardar, `vidrieras.editar` (y `crear` al crearla); poner en línea, `vidrieras.publicar_en_linea`; sacarla,
 *    `vidrieras.retirar_de_linea`; todo dentro de la transacción. Con el módulo `vidriera` en desarrollo (hoy) sale `MODULO_EN_DESARROLLO` y ningún dato. Acá no se decide ningún permiso.
 *  - **La empresa, la persona y la sucursal las pone el servidor.** El pedido no trae la empresa ni la persona; la sucursal que trae solo se compara con la que el servidor fijó. Una carta
 *    de otra empresa es indistinguible de una que no existe: el genérico.
 *  - **Repetir no duplica.** Guardar lleva la clave de la carta (la fija la página): la misma otra vez devuelve la carta ya creada. Poner y sacar piden un ESTADO, no alternan: dos «Poner en
 *    línea» a la vez dejan UNA carta en línea y UNA auditoría; el segundo recibe «ya estaba».
 *  - **Dos cambios a la vez no se pisan.** Guardar y cambiar el estado llevan la versión que la persona vio; con una vieja el caso de uso rechaza sin escribir (el genérico) y la página recarga.
 *  - **Lo que la pantalla no edita no se pierde.** El mensaje de portada (sin campo en esta pantalla: pregunta pendiente), el estado y el modelo se toman de lo vigente al guardar; poner o sacar de línea conserva también la cara, el color y el logo.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeCatalogo`): un fallo inesperado sale sin detalle y con referencia; un nombre inválido sale con el genérico.
 */

export type DependenciasDeCartaEnLineaWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCarta, "guardarCartaPublica">;
  consultas: () => Pick<ConsultasDeCatalogo, "verCartaPublica">;
  /** La dirección propia activa de la carta de la empresa, o `null` si no tiene (entonces vale la de la marca). */
  hostPublicoDeLaCarta: () => (contexto: ContextoOperativo) => Promise<string | null>;
  respuesta: DependenciasDeRespuesta;
  /** Para el logo del centro del QR: el traedor seguro del logo (el mismo de la página pública), la memoria de sus bytes y el portal (su logo es el de la empresa). */
  traedorDeLogo: () => Pick<ImagenesExternas, "traerLogo">;
  memoriaDeLogo: () => MemoriaDeLogos;
  portal: () => Pick<ConsultasDePortal, "verPortalDeLaVidriera">;
}>;

/** La carta como la ve quien la administra. */
export type CartaDeLaPantalla = Readonly<{
  id: string;
  nombre: string;
  rubro: string | null;
  lugar: string | null;
  /** El mensaje de la portada del Libro (DEC-CAT-004): `null` si no tiene. */
  mensajeDePortada: string | null;
  /** El modelo guardado (Lista o Libro; DEC-CAT-004): la pantalla parte de él, para que guardar otra cosa no lo cambie. */
  modelo: string;
  estado: "EN_LINEA" | "FUERA_DE_LINEA";
  version: number;
  /** La identidad que eligió la persona (V1): `null` es «sin elegir» (usa lo de la empresa); el logo, como la dirección guardada. */
  cara: string | null;
  colorPropio: string | null;
  logo: string | null;
  /** DEC-CAT-017 a 019: cómo termina la dirección elegida, la portada (como la dirección guardada) y los enlaces de las redes (WhatsApp, sólo el número); `null` = sin eso. */
  nombreDeDireccion: string | null;
  portada: string | null;
  redes: RedesDeCarta;
}>;

export type CartaEnLineaParaLaPantalla = Readonly<{
  /** `null` si la sucursal todavía no tiene carta. */
  carta: CartaDeLaPantalla | null;
  /** La dirección pública para copiar; `null` mientras no hay carta. */
  direccion: string | null;
  /** El QR de la dirección como SVG (texto); `null` si no hay carta o la marca todavía no tiene host. */
  qrSvg: string | null;
  /** Cuántos productos salen hoy en la carta de la sucursal y cuántos se quedan afuera, por motivo (lo que entrega `verCartaPublica`). */
  salen: number;
  faltan: Readonly<{
    sinPrecio: number;
    sinSeccion: number;
    desactivados: number;
    ocultos: number;
  }>;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const SIN_REDES: RedesDeCarta = {
  instagram: null,
  whatsapp: null,
  ubicacion: null,
  facebook: null,
};

/**
 * El error de la carta tal como lo entiende `aRespuesta`. `traducirErrorDeCatalogo` deja pasar sin cambios un objeto con `codigo`, y el error de la perilla del QR
 * (`{ codigo: "FUNCION_NO_INCLUIDA" }`, extra de pago apagado) tiene esa forma: saldría como un fallo inesperado con referencia. Acá sale como el genérico. Previene: que quien no tiene
 * el extra vea «algo falló» en vez de «no permitido». (Hallazgo: la misma salida le pasa a `venta_por_fracciones_y_peso` en las otras pantallas; no se toca acá.)
 */
function traducirErrorDeLaCarta(error: unknown): unknown {
  if (
    typeof error === "object" &&
    error !== null &&
    ["FUNCION_NO_INCLUIDA", "LIMITE_DEL_PLAN"].includes(
      String((error as { codigo?: unknown }).codigo),
    )
  )
    return { codigo: "CATALOGO_ACCION_NO_PERMITIDA" };
  return traducirErrorDeCatalogo(error);
}

const conError = (error: unknown, d: DependenciasDeCartaEnLineaWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeLaCarta(error), d.respuesta),
});

/**
 * La dirección pública de la carta: el host público de la carta (`hostPublicoDeLaCarta`: el propio de la empresa o el de su marca, nunca el de la aplicación) y el camino de la carta
 * (`rutaPublicaDeLaCarta`, la única regla: `/<nombre>` si la empresa eligió uno, DEC-CAT-017; si no, `/<código>`); sin host, solo el camino (y sin QR).
 */
export function direccionPublicaDeLaCarta(
  host: string | null,
  codigo: string,
  nombreDeDireccion: string | null = null,
): string {
  const camino = rutaPublicaDeLaCarta({ codigo, nombreDeDireccion });
  return host === null ? camino : `https://${host}${camino}`;
}

/**
 * Los bytes del logo del QR de la carta (DDD:60, 12/11/2026): el de la SUCURSAL (el que eligió en «Identidad»); si no tiene, el de la EMPRESA (el del portal, si lo muestra); si tampoco, ninguno y el QR
 * sale común. Falla cerrado: cualquier problema (cuenta no activa, el traedor no pudo, el portal no se pudo leer) es QR común, nunca un error en la pantalla. La dirección que codifica no cambia.
 */
async function logoDelQrDeLaCarta(
  d: DependenciasDeCartaEnLineaWeb,
  contexto: ContextoOperativo,
  carta: NonNullable<VistaDeCartaPublica["carta"]>,
  cuentas: readonly string[],
): Promise<string | null> {
  const traedor = { traedor: d.traedorDeLogo(), memoria: d.memoriaDeLogo() };
  if (carta.logo !== null)
    return logoParaElQr(
      traedor,
      `carta|${carta.codigo}|logo|${direccionCanonica(carta.logo)}`,
      carta.logo,
      cuentas,
    );
  const portal = await d.portal().verPortalDeLaVidriera(contexto);
  if (!portal.ok || portal.valor === null) return null;
  const { datos } = portal.valor.portal;
  if (!datos.logoVisible || datos.logo === null) return null;
  return logoParaElQr(
    traedor,
    `portal|${portal.valor.portal.codigo}|logo|${direccionCanonica(datos.logo)}`,
    datos.logo,
    portal.valor.cuentasDeImagen,
  );
}

/** La carta de la sucursal con su dirección, su QR y cuántos productos salen. Es una LECTURA: no escribe ni audita. */
export async function verLaCartaEnLinea(
  d: DependenciasDeCartaEnLineaWeb,
  contexto: ContextoOperativo,
  entrada: Readonly<{ sucursalId: string }>,
): Promise<Respuesta<CartaEnLineaParaLaPantalla>> {
  try {
    const vista = await d.consultas().verCartaPublica(contexto, { sucursalId: entrada.sucursalId });
    if (!vista.ok) return conError(vista.error, d);
    const { carta, visibilidad, cuentasDeImagen } = vista.valor;
    // El host público de la carta (propio de la empresa o el de su marca; nunca el de la app, donde la carta no se sirve).
    const host = carta === null ? null : await d.hostPublicoDeLaCarta()(contexto);
    const direccion =
      carta === null
        ? null
        : direccionPublicaDeLaCarta(host, carta.codigo, carta.nombreDeDireccion);
    const logoDelQr =
      carta === null || host === null
        ? null
        : await logoDelQrDeLaCarta(d, contexto, carta, cuentasDeImagen).catch(() => null);
    return {
      ok: true,
      dato: {
        carta:
          carta === null
            ? null
            : {
                id: carta.id,
                nombre: carta.nombre,
                rubro: carta.rubro,
                lugar: carta.lugar,
                mensajeDePortada: carta.mensajeDePortada,
                modelo: carta.modelo,
                estado: carta.estado,
                version: carta.version,
                cara: carta.cara,
                colorPropio: carta.colorPropio,
                logo: carta.logo === null ? null : direccionCanonica(carta.logo),
                nombreDeDireccion: carta.nombreDeDireccion,
                portada: carta.portada === null ? null : direccionCanonica(carta.portada),
                redes: carta.redes,
              },
        direccion,
        // El QR de la dirección completa, nivel «H», con el logo en el centro si lo hay (el logo cambia el dibujo, no la dirección). Sin host, no hay dirección completa que codificar.
        qrSvg:
          direccion === null || host === null
            ? null
            : logoDelQr === null
              ? qrComoSvg(direccion, "H")
              : qrConLogoComoSvg(direccion, logoDelQr),
        salen: visibilidad.salen,
        faltan: {
          sinPrecio: visibilidad.faltan.sinPrecio,
          sinSeccion: visibilidad.faltan.sinSeccion,
          desactivados: visibilidad.faltan.desactivados,
          ocultos: visibilidad.faltan.ocultos,
        },
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

type Guardada = Readonly<{
  cartaId: string;
  estado: "EN_LINEA" | "FUERA_DE_LINEA";
  version: number;
  yaExistia: boolean;
}>;

/**
 * Guarda los textos de la carta de la sucursal (la crea FUERA DE LÍNEA si no existe). El estado y el mensaje de portada se toman de lo vigente: guardar los textos no pone ni saca
 * la carta de línea ni borra el mensaje. El nombre vacío tiene su texto aprobado («Falta el nombre»); cualquier otro dato inválido es el genérico.
 */
export async function guardarLaCartaEnLinea(
  d: DependenciasDeCartaEnLineaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  sucursalDelServidor: string,
): Promise<Respuesta<Guardada>> {
  const pedido = leerElPedidoDeGuardarLaCarta(crudo);
  if (!pedido.ok || pedido.valor.sucursalId !== sucursalDelServidor)
    return { ok: false, error: GENERICO };
  const p = pedido.valor;
  if (p.nombre.trim() === "")
    return {
      ok: false,
      error: errorAPublico({ codigo: "CATALOGO_FALTA_EL_NOMBRE", campo: "nombre" }, d.respuesta),
    };
  try {
    const vista = await d.consultas().verCartaPublica(contexto, { sucursalId: p.sucursalId });
    if (!vista.ok) return conError(vista.error, d);
    const vigente = vista.valor.carta;
    const entrada = {
      id: p.cartaId,
      sucursalId: p.sucursalId,
      nombre: p.nombre,
      rubro: p.rubro,
      lugar: p.lugar,
      // El mensaje de portada: el del pedido (vacío lo borra) o, si no lo trae, el vigente (DEC-CAT-004).
      mensajeDePortada: p.mensaje ?? vigente?.mensajeDePortada ?? null,
      estado: vigente?.estado ?? ("FUERA_DE_LINEA" as const),
      // La identidad: lo que el pedido trae, o lo vigente si no la trae (el modelo, igual: el elegido en la pantalla, DEC-CAT-004, o el vigente).
      modelo: p.modelo ?? vigente?.modelo ?? null,
      cara: p.cara === undefined ? (vigente?.cara ?? null) : p.cara,
      colorPropio: p.colorPropio === undefined ? (vigente?.colorPropio ?? null) : p.colorPropio,
      logo: p.logo === undefined ? (vigente?.logo ?? null) : p.logo,
      nombreDeDireccion:
        p.nombreDeDireccion === undefined
          ? (vigente?.nombreDeDireccion ?? null)
          : p.nombreDeDireccion,
      portada: p.portada === undefined ? (vigente?.portada ?? null) : p.portada,
      // Cada red ausente conserva la vigente; la que viene (aun vacía) manda.
      redes: { ...(vigente?.redes ?? SIN_REDES), ...p.redes },
      ...(p.versionEsperada === null ? {} : { versionEsperada: p.versionEsperada }),
    };
    const guardada = await d.casosDeUso().guardarCartaPublica(contexto, entrada);
    return aRespuesta(
      guardada.ok ? guardada : err(traducirErrorDeLaCarta(guardada.error)),
      d.respuesta,
      (salida) => ({
        cartaId: salida.cartaId,
        estado: salida.estado,
        version: salida.version,
        yaExistia: salida.yaExistia,
      }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Pone la carta EN LÍNEA o la saca (`FUERA_DE_LINEA`), con la versión que la persona vio. Pide un estado, no alterna: repetirlo es éxito sin escribir. Los datos son los vigentes (solo cambia
 * el estado). Una carta que no es de la sucursal, o que no existe, es el genérico. Poner exige, dentro de la transacción del caso de uso: sucursal abierta, la perilla `vidriera_por_qr` y al menos un
 * producto que salga; sacar no exige nada de eso.
 */
export async function cambiarElEstadoDeLaCartaEnLinea(
  d: DependenciasDeCartaEnLineaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  sucursalDelServidor: string,
): Promise<Respuesta<Guardada>> {
  const pedido = leerElPedidoDeCambiarElEstadoDeLaCarta(crudo);
  if (!pedido.ok || pedido.valor.sucursalId !== sucursalDelServidor)
    return { ok: false, error: GENERICO };
  const p = pedido.valor;
  try {
    const vista = await d.consultas().verCartaPublica(contexto, { sucursalId: p.sucursalId });
    if (!vista.ok) return conError(vista.error, d);
    const vigente = vista.valor.carta;
    if (vigente === null || vigente.id !== p.cartaId) return { ok: false, error: GENERICO };
    const cambiada = await d.casosDeUso().guardarCartaPublica(contexto, {
      id: vigente.id,
      sucursalId: p.sucursalId,
      nombre: vigente.nombre,
      rubro: vigente.rubro,
      lugar: vigente.lugar,
      mensajeDePortada: vigente.mensajeDePortada,
      estado: p.estado,
      // Solo cambia el estado: la identidad vigente viaja igual (si no, poner en línea la borraría).
      modelo: vigente.modelo,
      cara: vigente.cara,
      colorPropio: vigente.colorPropio,
      logo: vigente.logo,
      nombreDeDireccion: vigente.nombreDeDireccion,
      portada: vigente.portada,
      redes: vigente.redes,
      versionEsperada: p.versionEsperada,
    });
    return aRespuesta(
      cambiada.ok ? cambiada : err(traducirErrorDeLaCarta(cambiada.error)),
      d.respuesta,
      (salida) => ({
        cartaId: salida.cartaId,
        estado: salida.estado,
        version: salida.version,
        yaExistia: salida.yaExistia,
      }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
