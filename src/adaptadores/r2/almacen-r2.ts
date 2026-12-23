import { createHash } from "node:crypto";
import {
  rechazoDeGuardado,
  VIGENCIA_DE_DESCARGA_EN_SEGUNDOS,
  VIGENCIA_DE_SUBIDA_EN_SEGUNDOS,
  LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO,
  type AlmacenDeArchivos,
  type ResultadoDeCopia,
  type ResultadoDeGuardado,
  type ResultadoDeLectura,
  type ResultadoDeVerificacion,
} from "../../puertos/almacen-de-archivos";
import type { ConfiguracionDeAlmacen } from "./configuracion";
import {
  HASH_DE_CUERPO_VACIO,
  codificarComponente,
  firmarCabeceras,
  firmarUrl,
  type CredencialesDeAlmacen,
} from "./sigv4";

/**
 * Almacén de archivos sobre Cloudflare R2 (API S3), con `fetch` global y la firma propia de `sigv4.ts` (sin librerías). El `fetch` y
 * el reloj se inyectan para probar sin red; nada acá llama a R2 en las pruebas.
 *
 * Contrato usado (documentación pública de R2, `developers.cloudflare.com/r2/api/s3/api` y `/presigned-urls`; NO verificado contra
 * un bucket real, lo verifica el dueño con una subida de prueba en preview):
 *  - host `<cuenta>.r2.cloudflarestorage.com`, ruta con el bucket (`/<bucket>/<clave>`), región `auto`, servicio `s3`;
 *  - `CopyObject` con `x-amz-copy-source-if-match` (soportado; `UploadPartCopy` NO lo soporta, por eso no se usa);
 *  - `PutObject` con `if-none-match: *` es atómico y responde 412 si la clave ya existe (lo usa `guardar`);
 *  - `PutObject` firmado por URL con el `content-type` firmado: otro tipo da 403.
 * El tamaño del `PUT` firmado NO se confía al proveedor: `verificar` mira el tamaño real y el SHA-256 de lo guardado antes de aceptarlo.
 * Un `200` de `CopyObject` con un `<Error>` en el cuerpo es un fallo (así lo hace S3). Los motivos nunca llevan URL firmada ni credencial.
 */
export type OpcionesDeAlmacenR2 = Readonly<{
  configuracion: ConfiguracionDeAlmacen;
  fetch?: typeof fetch;
  reloj: () => Date;
  tiempoMaximoEnMs?: number;
}>;

const REGION = "auto";
const SERVICIO = "s3";
const TIEMPO_MAXIMO_EN_MS = 20_000;
const ESTADOS_REINTENTABLES: ReadonlySet<number> = new Set([408, 429, 403, 409]);

/** Nombre para mostrar en la descarga: ASCII seguro como respaldo y UTF-8 codificado (RFC 5987) como nombre real. */
export function contenidoDeDescarga(nombre: string): string {
  const permitido = (c: string, ascii: boolean): boolean =>
    (ascii ? /[A-Za-z0-9._ ()-]/ : /[\p{L}\p{N}._ ()-]/u).test(c);
  const reemplazar = (texto: string, ascii: boolean): string =>
    Array.from(texto, (c) => (permitido(c, ascii) ? c : "_")).join("");
  const limpio =
    Array.from(reemplazar(nombre.normalize("NFC"), false))
      .slice(0, LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO)
      .join("") || "archivo";
  return `attachment; filename="${reemplazar(limpio, true)}"; filename*=UTF-8''${codificarComponente(limpio, false)}`;
}

export function crearAlmacenR2(opciones: OpcionesDeAlmacenR2): AlmacenDeArchivos {
  const { cuentaId, bucket, accessKeyId, secretAccessKey } = opciones.configuracion;
  const credenciales: CredencialesDeAlmacen = { accessKeyId, secretAccessKey };
  const host = `${cuentaId}.r2.cloudflarestorage.com`;
  const llamar = opciones.fetch ?? globalThis.fetch;
  const tiempoMaximo = opciones.tiempoMaximoEnMs ?? TIEMPO_MAXIMO_EN_MS;
  const rutaDe = (clave: string): string => `/${bucket}/${clave}`;
  const base = { host, credenciales, region: REGION, servicio: SERVICIO } as const;

  async function pedir(
    metodo: "GET" | "PUT" | "HEAD",
    clave: string,
    cabeceras: Record<string, string>,
    cuerpo?: Uint8Array<ArrayBuffer>,
  ): Promise<Response | { motivo: string }> {
    const firmadas = firmarCabeceras({
      ...base,
      metodo,
      ruta: rutaDe(clave),
      cabeceras,
      hashDelCuerpo:
        cuerpo === undefined
          ? HASH_DE_CUERPO_VACIO
          : createHash("sha256").update(cuerpo).digest("hex"),
      ahora: opciones.reloj(),
    });
    try {
      return await llamar(`https://${host}${codificarComponente(rutaDe(clave), true)}`, {
        method: metodo,
        headers: firmadas,
        ...(cuerpo === undefined ? {} : { body: cuerpo }),
        signal: AbortSignal.timeout(tiempoMaximo),
      });
    } catch {
      return { motivo: "no se pudo comunicar con el almacén de archivos" };
    }
  }
  const fallo = (estado: number): { tipo: "FALLO"; definitivo: boolean; motivo: string } => ({
    tipo: "FALLO",
    definitivo: estado >= 400 && estado < 500 && !ESTADOS_REINTENTABLES.has(estado),
    motivo: `el almacén de archivos respondió ${estado}`,
  });

  async function leer(
    pedido: Readonly<{ clave: string; maximoEnBytes: number }>,
  ): Promise<ResultadoDeLectura> {
    const { clave, maximoEnBytes } = pedido;
    const respuesta = await pedir("GET", clave, {});
    if ("motivo" in respuesta)
      return { tipo: "FALLO", definitivo: false, motivo: respuesta.motivo };
    if (respuesta.status === 404) return { tipo: "NO_EXISTE" };
    if (respuesta.status !== 200) return fallo(respuesta.status);
    const informado = Number(respuesta.headers.get("content-length"));
    if (Number.isSafeInteger(informado) && informado > maximoEnBytes) {
      return { tipo: "DEMASIADO_GRANDE", tamanoEnBytes: informado };
    }
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    if (bytes.length > maximoEnBytes)
      return { tipo: "DEMASIADO_GRANDE", tamanoEnBytes: bytes.length };
    return { tipo: "LEIDO", bytes };
  }

  /** La clave ya existe: es un reintento solo si tiene exactamente estos bytes. */
  async function compararConLoGuardado(
    clave: string,
    bytes: Uint8Array,
  ): Promise<ResultadoDeGuardado> {
    const previo = await leer({ clave, maximoEnBytes: bytes.length });
    if (previo.tipo === "FALLO") return previo;
    if (previo.tipo === "NO_EXISTE") {
      return { tipo: "FALLO", definitivo: false, motivo: "el archivo cambió mientras se guardaba" };
    }
    return previo.tipo === "LEIDO" && Buffer.from(previo.bytes).equals(bytes)
      ? { tipo: "GUARDADO", yaEstaba: true }
      : { tipo: "OTRO_CONTENIDO" };
  }

  return {
    leer,

    async guardar(pedido): Promise<ResultadoDeGuardado> {
      const rechazo = rechazoDeGuardado(pedido);
      if (rechazo !== null) return rechazo;
      // Copia propia: lo que se firma es lo que se manda, aunque quien llama cambie su arreglo después.
      const bytes = new Uint8Array(pedido.bytes);
      const respuesta = await pedir(
        "PUT",
        pedido.clave,
        { "content-type": pedido.tipoDeContenido, "if-none-match": "*" },
        bytes,
      );
      if ("motivo" in respuesta)
        return { tipo: "FALLO", definitivo: false, motivo: respuesta.motivo };
      if (respuesta.status === 412) return compararConLoGuardado(pedido.clave, bytes);
      if (respuesta.status !== 200) return fallo(respuesta.status);
      return { tipo: "GUARDADO", yaEstaba: false };
    },

    firmarSubida({ clave, tipoDeContenido }) {
      const url = firmarUrl({
        ...base,
        metodo: "PUT",
        ruta: rutaDe(clave),
        cabeceras: { "content-type": tipoDeContenido },
        vigenciaEnSegundos: VIGENCIA_DE_SUBIDA_EN_SEGUNDOS,
        ahora: opciones.reloj(),
      });
      return {
        url,
        cabeceras: { "content-type": tipoDeContenido },
        vigenciaEnSegundos: VIGENCIA_DE_SUBIDA_EN_SEGUNDOS,
      };
    },

    firmarDescarga({ clave, tipoDeContenido, nombreParaMostrar }) {
      return firmarUrl({
        ...base,
        metodo: "GET",
        ruta: rutaDe(clave),
        consulta: {
          "response-content-type": tipoDeContenido,
          "response-content-disposition": contenidoDeDescarga(nombreParaMostrar),
        },
        vigenciaEnSegundos: VIGENCIA_DE_DESCARGA_EN_SEGUNDOS,
        ahora: opciones.reloj(),
      });
    },

    async verificar({ clave, maximoEnBytes }): Promise<ResultadoDeVerificacion> {
      const cabeza = await pedir("HEAD", clave, {});
      if ("motivo" in cabeza) return { tipo: "FALLO", definitivo: false, motivo: cabeza.motivo };
      if (cabeza.status === 404) return { tipo: "NO_EXISTE" };
      if (cabeza.status !== 200) return fallo(cabeza.status);
      const etag = cabeza.headers.get("etag") ?? "";
      const tamano = Number(cabeza.headers.get("content-length"));
      if (etag === "" || !Number.isSafeInteger(tamano) || tamano < 0) {
        return {
          tipo: "FALLO",
          definitivo: false,
          motivo: "la respuesta del almacén no trae tamaño o etiqueta",
        };
      }
      if (tamano > maximoEnBytes) return { tipo: "DEMASIADO_GRANDE", tamanoEnBytes: tamano };
      // Se lee con If-Match: si otro PUT lo pisó entre el HEAD y el GET, se rechaza (412) y no se aprueba un archivo que no es el mirado.
      const cuerpo = await pedir("GET", clave, { "if-match": etag });
      if ("motivo" in cuerpo) return { tipo: "FALLO", definitivo: false, motivo: cuerpo.motivo };
      if (cuerpo.status === 404) return { tipo: "NO_EXISTE" };
      if (cuerpo.status === 412)
        return {
          tipo: "FALLO",
          definitivo: false,
          motivo: "el archivo cambió mientras se verificaba",
        };
      if (cuerpo.status !== 200) return fallo(cuerpo.status);
      const bytes = Buffer.from(await cuerpo.arrayBuffer());
      if (bytes.length > maximoEnBytes)
        return { tipo: "DEMASIADO_GRANDE", tamanoEnBytes: bytes.length };
      if (bytes.length !== tamano) {
        return {
          tipo: "FALLO",
          definitivo: false,
          motivo: "el tamaño leído no coincide con el informado",
        };
      }
      return {
        tipo: "EXISTE",
        tamanoEnBytes: bytes.length,
        etag,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    },

    async copiarSiCoincide({ origen, destino, etag }): Promise<ResultadoDeCopia> {
      const respuesta = await pedir("PUT", destino, {
        "x-amz-copy-source": codificarComponente(rutaDe(origen), true),
        "x-amz-copy-source-if-match": etag,
      });
      if ("motivo" in respuesta)
        return { tipo: "FALLO", definitivo: false, motivo: respuesta.motivo };
      if (respuesta.status === 412) return { tipo: "CAMBIO_EL_ORIGEN" };
      if (respuesta.status === 404) return { tipo: "ORIGEN_AUSENTE" };
      if (respuesta.status !== 200) return fallo(respuesta.status);
      const texto = await respuesta.text();
      if (texto.includes("<Error>") || texto.includes("<Error ")) {
        return {
          tipo: "FALLO",
          definitivo: false,
          motivo: "el almacén de archivos informó un error al copiar",
        };
      }
      return { tipo: "COPIADO" };
    },
  };
}
