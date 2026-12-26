import type { Resultado } from "../primitivas/resultado/resultado";

/** Los adjuntos de un correo RECIBIDO, tal como los anuncia el proveedor de correo. Todo es dato de un tercero. */
export type AdjuntoAnunciado = Readonly<{
  idExterno: string;
  nombre: string | null;
  tamanoAnunciado: number | null;
  /** Imagen dentro del cuerpo del mail (logo, firma). */
  incrustado: boolean;
  /** Permiso al portador de corta vida: no se guarda ni se registra. */
  urlDeDescarga: string;
}>;

export type LectorDeAdjuntosRecibidos = Readonly<{
  listar(
    emailId: string,
  ): Promise<Resultado<readonly AdjuntoAnunciado[], "NO_ENCONTRADO" | "NO_DISPONIBLE">>;
  bajar(
    adjunto: AdjuntoAnunciado,
    topeEnBytes: number,
  ): Promise<Resultado<Uint8Array, "DEMASIADO_GRANDE" | "NO_DISPONIBLE">>;
}>;
