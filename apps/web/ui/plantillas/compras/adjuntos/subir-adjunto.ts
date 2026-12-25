/**
 * La subida de un archivo desde el navegador, sin React: pedir la URL firmada, mandar el archivo directo al almacén y confirmar. El `subidaId` lo pone quien llama y se conserva al reintentar: repetir no duplica (lo garantiza el servidor).
 * El motivo de una falla es el mismo conjunto cerrado que devuelve el servidor; lo que corta la red o el almacén es «no se pudo».
 */
export type MotivoDeSubida = "TIPO" | "TAMANO" | "TOPE" | "ALMACEN" | "NO_PERMITIDO" | "NO_SE_PUDO";

export type RespuestaDeSubida<T> =
  Readonly<{ ok: true; dato: T }> | Readonly<{ ok: false; motivo: MotivoDeSubida }>;

export type AccionesDeSubida = Readonly<{
  pedir: (entrada: {
    subidaId: string;
    nombre: string;
    tipo: string;
    tamanoEnBytes: number;
    huellaSha256: string;
  }) => Promise<RespuestaDeSubida<{ url: string; cabeceras: Readonly<Record<string, string>> }>>;
  confirmar: (entrada: { subidaId: string }) => Promise<RespuestaDeSubida<null>>;
}>;

const huellaDe = async (bytes: ArrayBuffer): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

export async function subirAdjunto(
  archivo: File,
  subidaId: string,
  tamanoMaximo: number,
  acciones: AccionesDeSubida,
  almacen: typeof fetch = fetch,
): Promise<RespuestaDeSubida<null>> {
  // El tamaño se mira antes de leer el archivo (leer uno enorme traba el navegador); el servidor lo vuelve a decidir.
  if (archivo.size < 1 || archivo.size > tamanoMaximo) return { ok: false, motivo: "TAMANO" };
  try {
    const bytes = await archivo.arrayBuffer();
    const pedido = await acciones.pedir({
      subidaId,
      nombre: archivo.name,
      tipo: archivo.type,
      tamanoEnBytes: archivo.size,
      huellaSha256: await huellaDe(bytes),
    });
    if (!pedido.ok) return pedido;
    const puesto = await almacen(pedido.dato.url, {
      method: "PUT",
      headers: pedido.dato.cabeceras,
      body: archivo,
    });
    if (!puesto.ok) return { ok: false, motivo: "NO_SE_PUDO" };
    return await acciones.confirmar({ subidaId });
  } catch {
    return { ok: false, motivo: "NO_SE_PUDO" };
  }
}
