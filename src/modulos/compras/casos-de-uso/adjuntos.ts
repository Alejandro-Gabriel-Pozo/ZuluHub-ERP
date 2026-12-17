import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES,
  type AlmacenDeArchivos,
  type SubidaFirmada,
} from "../../../puertos/almacen-de-archivos";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claveDefinitivaDe,
  clavePendienteDe,
  datosDeLaSubidaDesdeEntrada,
} from "../dominio/adjunto";
import { esUuid } from "../dominio/identificadores";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import {
  TOPE_DE_ADJUNTOS_VIGENTES,
  type AdjuntoGuardado,
  type ObjetivoDeAdjunto,
  type SubidaGuardada,
} from "../persistencia/repositorio-de-adjuntos";
import { autorizar, traducir } from "./comun";
import type { DependenciasDeCompras as DependenciasBase } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { exigirAccesoParaEscribir } from "./guarda-de-adjuntos";

type R<S> = Resultado<S, ErrorDeCompras>;

/** Lo que suman los adjuntos a las dependencias de compras: el almacén de archivos (R2). Sin él no se sube ni se baja nada (cierra: `ALMACEN_NO_DISPONIBLE`); la composición lo arma perezoso y falla cerrado si faltan sus variables. */
export type ConAlmacen = Readonly<{ almacen?: AlmacenDeArchivos | undefined }>;
type DependenciasDeCompras = DependenciasBase & ConAlmacen;

/** El objetivo que pide la pantalla: una factura (o gasto) o un pago. El servidor lo vuelve a buscar en la empresa del contexto: nada de esto se cree. */
export type ObjetivoPedido = Readonly<{ tipo: "COMPROBANTE" | "PAGO"; id: string }>;

export type EntradaDePedirSubida = Readonly<{
  /** Un UUID que genera la pantalla al elegir el archivo: es la idempotencia del pedido, el id del adjunto y parte de la clave del objeto. */
  subidaId: string;
  objetivo: ObjetivoPedido;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  /** SHA-256 del archivo en hexadecimal: el servidor lo VERIFICA leyendo lo que se subió. */
  huellaSha256: string;
}>;
export type SalidaDePedirSubida = Readonly<{
  subidaId: string;
  /** Un permiso al portador: no se registra ni se guarda. Vale pocos minutos. */
  subida: SubidaFirmada;
  /** El nombre con que se va a mostrar el archivo (ya normalizado). */
  nombre: string;
  yaExistia: boolean;
}>;

export type EntradaDeConfirmarSubida = Readonly<{ subidaId: string }>;
export type SalidaDeConfirmarSubida = Readonly<{
  adjuntoId: string;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  yaExistia: boolean;
}>;

export type EntradaDeAnularAdjunto = Readonly<{ adjuntoId: string; motivo: string }>;
export type SalidaDeAnularAdjunto = Readonly<{ anulado: true; yaExistia: boolean }>;

const mismoObjetivo = (a: ObjetivoDeAdjunto, b: ObjetivoPedido): boolean =>
  a.tipo === b.tipo && a.id === b.id;

function sinAlmacen(dependencias: DependenciasDeCompras): AlmacenDeArchivos | null {
  return dependencias.almacen ?? null;
}

/** Hablar con el almacén puede lanzar (faltan sus variables de entorno): es «el almacén no está disponible», nunca un error sin nombre. */
async function conElAlmacen<T>(
  trabajo: () => Promise<T> | T,
): Promise<Resultado<T, "ALMACEN_NO_DISPONIBLE">> {
  try {
    return ok(await trabajo());
  } catch {
    return err("ALMACEN_NO_DISPONIBLE");
  }
}

/**
 * PEDIR LA SUBIDA de un archivo a una factura o a un pago (adjuntos de Compras, 0195; dueño 16/12/2026): valida lo que declara el navegador (tipo PDF/JPG/PNG, de 1 byte a 10 MB, SHA-256), guarda el pedido y devuelve
 * una URL firmada para que el navegador suba el archivo al almacén (pendientes, que el almacén limpia al día). Repetir el pedido (mismo `subidaId`) devuelve la misma subida, sin duplicar; el mismo `subidaId` con otro
 * contenido es `CLAVE_REUTILIZADA`. Permisos y alcance: `guarda-de-adjuntos.ts` (el único lugar). No toca stock, caja ni el libro. No se audita: no mueve nada hasta que se confirma.
 */
export function armarPedirSubidaDeAdjunto(dependencias: DependenciasDeCompras) {
  return async function pedirSubidaDeAdjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDePedirSubida,
  ): Promise<R<SalidaDePedirSubida>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const almacen = sinAlmacen(dependencias);
    if (almacen === null) return err("ALMACEN_NO_DISPONIBLE");
    if (!esUuid(entrada.subidaId)) return err("IDENTIFICADOR_INVALIDO");
    if (entrada.objetivo.tipo !== "COMPROBANTE" && entrada.objetivo.tipo !== "PAGO")
      return err("IDENTIFICADOR_INVALIDO");
    const datos = datosDeLaSubidaDesdeEntrada(entrada);
    if (!datos.ok) return datos;
    const objetivo: ObjetivoDeAdjunto = { tipo: entrada.objetivo.tipo, id: entrada.objetivo.id };
    const resultado = traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SubidaGuardada & { yaExistia: boolean }>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.pedirSubidaDeAdjunto),
          );
          if (!permiso.ok) return permiso;
          const acceso = await exigirAccesoParaEscribir(tx, contexto, dependencias, objetivo);
          if (!acceso.ok) return acceso;
          const previa = await tx.adjuntosDeCompras.subidaPorId(empresaId, entrada.subidaId);
          if (previa !== null) {
            const igual =
              mismoObjetivo(previa.objetivo, entrada.objetivo) &&
              previa.nombre === datos.valor.nombre &&
              previa.tipo === datos.valor.tipo &&
              previa.tamanoEnBytes === datos.valor.tamanoEnBytes &&
              previa.huellaSha256 === datos.valor.huellaSha256 &&
              previa.creadaPor === persona;
            return igual ? ok({ ...previa, yaExistia: true }) : err("CLAVE_REUTILIZADA");
          }
          if (
            (await tx.adjuntosDeCompras.vigentesDe(empresaId, objetivo)).length >=
            TOPE_DE_ADJUNTOS_VIGENTES
          )
            return err("ADJUNTO_TOPE");
          const nueva = {
            id: entrada.subidaId,
            objetivo,
            nombre: datos.valor.nombre,
            tipo: datos.valor.tipo,
            tamanoEnBytes: datos.valor.tamanoEnBytes,
            huellaSha256: datos.valor.huellaSha256,
            clavePendiente: clavePendienteDe(empresaId, entrada.subidaId),
            claveDeIdempotencia: `subida-${entrada.subidaId}`,
            creadaPor: persona,
          } as const;
          await tx.adjuntosDeCompras.insertarSubida(empresaId, nueva);
          const guardada = await tx.adjuntosDeCompras.subidaPorId(empresaId, entrada.subidaId);
          return guardada === null
            ? err("ADJUNTO_NO_ENCONTRADO")
            : ok({ ...guardada, yaExistia: false });
        },
      ),
    );
    if (!resultado.ok) return resultado;
    const s = resultado.valor;
    const firmada = await conElAlmacen(() =>
      almacen.firmarSubida({
        clave: s.clavePendiente,
        tipoDeContenido: s.tipo,
        tamanoEnBytes: s.tamanoEnBytes,
      }),
    );
    if (!firmada.ok) return firmada;
    return ok({ subidaId: s.id, subida: firmada.valor, nombre: s.nombre, yaExistia: s.yaExistia });
  };
}

/**
 * CONFIRMAR la subida: mira lo que quedó en el almacén (tamaño real y SHA-256 de lo guardado; no se confía en el proveedor), lo copia a su lugar definitivo solo si sigue siendo el mismo objeto, y deja el adjunto y su
 * auditoría en UNA transacción. Antes y después de hablar con el almacén se vuelven a chequear permiso y alcance (el almacén se mira FUERA de la transacción: nunca se espera a la red con la base abierta). Repetir (mismo
 * `subidaId`, también dos a la vez) devuelve el mismo adjunto: la base tiene la única `(empresa, subida)` y el repositorio bloquea el objetivo antes de mirar. Si el objetivo ya tiene 10 adjuntos vigentes: `ADJUNTO_TOPE`.
 * Si la copia sale y la transacción falla queda un objeto sin fila en `archivos/` (inofensivo: nadie lo ve; limpieza manual futura).
 */
export function armarConfirmarSubidaDeAdjunto(dependencias: DependenciasDeCompras) {
  return async function confirmarSubidaDeAdjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfirmarSubida,
  ): Promise<R<SalidaDeConfirmarSubida>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const almacen = sinAlmacen(dependencias);
    if (almacen === null) return err("ALMACEN_NO_DISPONIBLE");
    if (!esUuid(entrada.subidaId)) return err("IDENTIFICADOR_INVALIDO");
    const accion = accionesDeCaso(DECLARACIONES.confirmarSubidaDeAdjunto);

    const salida = (a: AdjuntoGuardado, yaExistia: boolean): SalidaDeConfirmarSubida => ({
      adjuntoId: a.id,
      nombre: a.nombre,
      tipo: a.tipo,
      tamanoEnBytes: a.tamanoEnBytes,
      yaExistia,
    });

    // 1. Permiso, alcance y qué se pidió subir (sin escribir).
    const previa = traducir(
      await dependencias.transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (
          tx,
        ): Promise<R<Readonly<{ subida: SubidaGuardada; adjunto: AdjuntoGuardado | null }>>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, accion);
          if (!permiso.ok) return permiso;
          const subida = await tx.adjuntosDeCompras.subidaPorId(empresaId, entrada.subidaId);
          if (subida === null) return err("ADJUNTO_NO_ENCONTRADO");
          const acceso = await exigirAccesoParaEscribir(
            tx,
            contexto,
            dependencias,
            subida.objetivo,
          );
          if (!acceso.ok) return acceso;
          return ok({
            subida,
            adjunto: await tx.adjuntosDeCompras.adjuntoDeLaSubida(empresaId, subida.id),
          });
        },
      ),
    );
    if (!previa.ok) return previa;
    if (previa.valor.adjunto !== null) return ok(salida(previa.valor.adjunto, true));
    const { subida } = previa.valor;

    // 2. El almacén, fuera de la transacción: el objeto tiene que ser EXACTAMENTE lo que se pidió subir.
    const miradoR = await conElAlmacen(() =>
      almacen.verificar({
        clave: subida.clavePendiente,
        maximoEnBytes: TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES,
      }),
    );
    if (!miradoR.ok) return miradoR;
    const mirado = miradoR.valor;
    if (mirado.tipo === "FALLO") return err("ALMACEN_NO_DISPONIBLE");
    if (mirado.tipo === "NO_EXISTE") return err("ARCHIVO_NO_SUBIDO");
    if (mirado.tipo === "DEMASIADO_GRANDE") return err("ARCHIVO_TAMANO_INVALIDO");
    if (mirado.tamanoEnBytes !== subida.tamanoEnBytes || mirado.sha256 !== subida.huellaSha256) {
      return err("ARCHIVO_DISTINTO_DE_LO_PEDIDO");
    }
    const claveDelObjeto = claveDefinitivaDe(empresaId, subida.id);
    const copiaR = await conElAlmacen(() =>
      almacen.copiarSiCoincide({
        origen: subida.clavePendiente,
        destino: claveDelObjeto,
        etag: mirado.etag,
      }),
    );
    if (!copiaR.ok) return copiaR;
    const copia = copiaR.valor;
    if (copia.tipo === "FALLO") return err("ALMACEN_NO_DISPONIBLE");
    if (copia.tipo === "ORIGEN_AUSENTE") return err("ARCHIVO_NO_SUBIDO");
    if (copia.tipo === "CAMBIO_EL_ORIGEN") return err("ARCHIVO_DISTINTO_DE_LO_PEDIDO");

    // 3. El adjunto y su auditoría, juntos.
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfirmarSubida>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, accion);
          if (!permiso.ok) return permiso;
          const acceso = await exigirAccesoParaEscribir(
            tx,
            contexto,
            dependencias,
            subida.objetivo,
          );
          if (!acceso.ok) return acceso;
          const hecho = await tx.adjuntosDeCompras.confirmar(empresaId, {
            subida,
            claveDelObjeto,
            registradoPor: persona,
          });
          if (hecho.estado === "TOPE") return err("ADJUNTO_TOPE");
          if (hecho.estado === "CREADO") {
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: persona,
              accion: "ADJUNTO_CONFIRMADO",
              entidad: "archivo_adjunto",
              entidadId: hecho.adjunto.id,
              despues: {
                objetivo: subida.objetivo.tipo,
                objetivoId: subida.objetivo.id,
                tipo: hecho.adjunto.tipo,
                tamanoEnBytes: hecho.adjunto.tamanoEnBytes,
                huellaSha256: hecho.adjunto.huellaSha256,
              },
            });
          }
          return ok(salida(hecho.adjunto, hecho.estado === "YA_EXISTIA"));
        },
      ),
    );
  };
}

/**
 * ANULAR un adjunto: queda una fila espejo con quién, cuándo y por qué (el archivo no se borra del almacén ni de la base). Repetir la misma anulación (la misma persona, el mismo motivo) devuelve `yaExistia`; otra
 * anulación de un adjunto ya anulado es `ADJUNTO_YA_ANULADO`. Dos anulaciones a la vez dejan UNA (la única `(empresa, anula_a)` y el bloqueo del objetivo). Permisos y alcance: `guarda-de-adjuntos.ts`.
 */
export function armarAnularAdjunto(dependencias: DependenciasDeCompras) {
  return async function anularAdjunto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularAdjunto,
  ): Promise<R<SalidaDeAnularAdjunto>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.adjuntoId)) return err("ADJUNTO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularAdjunto>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.anularAdjunto),
          );
          if (!permiso.ok) return permiso;
          const adjunto = await tx.adjuntosDeCompras.porId(empresaId, entrada.adjuntoId);
          // Una fila espejo no es un adjunto que se pueda anular.
          if (adjunto === null || adjunto.anulaA !== null) return err("ADJUNTO_NO_ENCONTRADO");
          const acceso = await exigirAccesoParaEscribir(
            tx,
            contexto,
            dependencias,
            adjunto.objetivo,
          );
          if (!acceso.ok) return acceso;
          const espejoId = await tx.adjuntosDeCompras.espejoDe(empresaId, adjunto.id);
          if (espejoId !== null) {
            const espejo = await tx.adjuntosDeCompras.porId(empresaId, espejoId);
            return espejo !== null &&
              espejo.registradoPor === persona &&
              espejo.motivoDeAnulacion === motivo.valor
              ? ok({ anulado: true, yaExistia: true })
              : err("ADJUNTO_YA_ANULADO");
          }
          const id = await tx.adjuntosDeCompras.anular(empresaId, adjunto, {
            motivo: motivo.valor,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "ADJUNTO_ANULADO",
            entidad: "archivo_adjunto",
            entidadId: adjunto.id,
            antes: {
              estado: "VIGENTE",
              objetivo: adjunto.objetivo.tipo,
              objetivoId: adjunto.objetivo.id,
            },
            despues: { estado: "ANULADO", motivo: motivo.valor, espejoId: id },
          });
          return ok({ anulado: true, yaExistia: false });
        },
      ),
    );
  };
}
