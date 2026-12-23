import { createHash } from "node:crypto";
import { rechazoDeGuardado, type AlmacenDeArchivos } from "../../puertos/almacen-de-archivos";
import { codificarComponente } from "./sigv4";

/**
 * Almacén falso para pruebas y desarrollo: los objetos viven en memoria y no sale nada de la máquina. Se comporta como el real en lo
 * que importa: la etiqueta cambia cuando cambia el contenido, la copia condicional respeta la etiqueta, y repetir una copia con el
 * mismo destino no cambia nada. `subir` hace de `PUT` del navegador a una URL firmada; `guardar` nunca pisa una clave ocupada.
 */
export type AlmacenFalso = AlmacenDeArchivos &
  Readonly<{
    subir(clave: string, bytes: Uint8Array, tipoDeContenido: string): void;
    contenido(clave: string): Uint8Array | undefined;
    claves(): readonly string[];
    /** Cada `copiarSiCoincide` recibido, repetidos incluidos. */
    copias(): readonly Readonly<{ origen: string; destino: string; etag: string }>[];
    /** Hace fallar las próximas `cantidad` verificaciones o copias (red caída). */
    fallarLasProximas(cantidad: number): void;
  }>;

type Objeto = { bytes: Uint8Array; tipo: string; version: number };

export function crearAlmacenFalso(): AlmacenFalso {
  const objetos = new Map<string, Objeto>();
  const copias: { origen: string; destino: string; etag: string }[] = [];
  let versiones = 0;
  let fallosPendientes = 0;
  const etagDe = (o: Objeto): string =>
    `"${createHash("sha256").update(o.bytes).update(String(o.version)).digest("hex")}"`;
  const cae = (): boolean => {
    if (fallosPendientes === 0) return false;
    fallosPendientes -= 1;
    return true;
  };

  return {
    firmarSubida({ clave, tipoDeContenido }) {
      return {
        url: `https://almacen-falso.invalid/${codificarComponente(clave, true)}?firma=falsa`,
        cabeceras: { "content-type": tipoDeContenido },
        vigenciaEnSegundos: 600,
      };
    },
    firmarDescarga({ clave }) {
      return `https://almacen-falso.invalid/${codificarComponente(clave, true)}?descarga=falsa`;
    },
    async guardar(pedido) {
      const rechazo = rechazoDeGuardado(pedido);
      if (rechazo !== null) return rechazo;
      const bytes = new Uint8Array(pedido.bytes);
      await Promise.resolve();
      if (cae()) return { tipo: "FALLO", definitivo: false, motivo: "fallo programado" };
      const previo = objetos.get(pedido.clave);
      if (previo !== undefined) {
        return Buffer.from(previo.bytes).equals(bytes)
          ? { tipo: "GUARDADO", yaEstaba: true }
          : { tipo: "OTRO_CONTENIDO" };
      }
      versiones += 1;
      objetos.set(pedido.clave, { bytes, tipo: pedido.tipoDeContenido, version: versiones });
      return { tipo: "GUARDADO", yaEstaba: false };
    },
    async leer({ clave, maximoEnBytes }) {
      await Promise.resolve();
      if (cae()) return { tipo: "FALLO", definitivo: false, motivo: "fallo programado" };
      const o = objetos.get(clave);
      if (o === undefined) return { tipo: "NO_EXISTE" };
      if (o.bytes.length > maximoEnBytes)
        return { tipo: "DEMASIADO_GRANDE", tamanoEnBytes: o.bytes.length };
      return { tipo: "LEIDO", bytes: o.bytes };
    },
    async verificar({ clave, maximoEnBytes }) {
      await Promise.resolve();
      if (cae()) return { tipo: "FALLO", definitivo: false, motivo: "fallo programado" };
      const o = objetos.get(clave);
      if (o === undefined) return { tipo: "NO_EXISTE" };
      if (o.bytes.length > maximoEnBytes)
        return { tipo: "DEMASIADO_GRANDE", tamanoEnBytes: o.bytes.length };
      return {
        tipo: "EXISTE",
        tamanoEnBytes: o.bytes.length,
        etag: etagDe(o),
        sha256: createHash("sha256").update(o.bytes).digest("hex"),
      };
    },
    async copiarSiCoincide({ origen, destino, etag }) {
      copias.push({ origen, destino, etag });
      await Promise.resolve();
      if (cae()) return { tipo: "FALLO", definitivo: false, motivo: "fallo programado" };
      const o = objetos.get(origen);
      if (o === undefined) return { tipo: "ORIGEN_AUSENTE" };
      if (etagDe(o) !== etag) return { tipo: "CAMBIO_EL_ORIGEN" };
      versiones += 1;
      objetos.set(destino, { bytes: o.bytes, tipo: o.tipo, version: o.version });
      return { tipo: "COPIADO" };
    },
    subir(clave, bytes, tipoDeContenido) {
      versiones += 1;
      objetos.set(clave, { bytes, tipo: tipoDeContenido, version: versiones });
    },
    contenido: (clave) => objetos.get(clave)?.bytes,
    claves: () => [...objetos.keys()],
    copias: () => copias,
    fallarLasProximas(cantidad) {
      fallosPendientes = cantidad;
    },
  };
}
