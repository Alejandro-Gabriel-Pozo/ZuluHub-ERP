import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TramoDeNoches } from "../dominio/bloqueos";

/** Lo que se puede deshacer de una estadía (0315). */
export type AccionDeshacible = "ENTRADA" | "SALIDA" | "NO_SHOW" | "CANCELACION";

/** Lo último que se hizo con la estadía: quién y cuándo (la fila de la estadía lo guarda hasta que se deshace). */
export type AccionHecha = Readonly<{
  accion: AccionDeshacible;
  hechaPor: string;
  hechaEn: Date;
  /** Solo al cancelar. */
  motivoDeCancelacion: string | null;
  anonimizada: boolean;
}>;

export type AltaDeDeshacer = Readonly<{
  id: string;
  sucursalId: string;
  estadiaId: string;
  hecha: AccionHecha;
  /** Solo al deshacer una salida: a qué salida y habitación se vuelve. */
  salidaAnterior: string | null;
  habitacionAnterior: string | null;
  motivo: string | null;
  huella: string;
  hechoPor: string;
  hechoEn: Date;
}>;

export interface RepositorioDeEstadiasDeshacer {
  accionHecha(empresa: EmpresaId, estadiaId: string): Promise<AccionHecha | null>;
  deshacerPorId(
    empresa: EmpresaId,
    id: string,
  ): Promise<Readonly<{ estadiaId: string; huella: string }> | null>;
  /** `false` si el id o esa acción ya estaban registrados. */
  anotarDeshacer(empresa: EmpresaId, alta: AltaDeDeshacer): Promise<boolean>;
  /** Las noches que la estadía tenía al registrar la salida: las que siguen y las que esa salida liberó. */
  nochesAlSalir(
    empresa: EmpresaId,
    estadiaId: string,
    salidaEn: Date,
  ): Promise<readonly TramoDeNoches[]>;
  /** Las noches que liberó una cancelación o un «no vino». */
  nochesLiberadasEn(
    empresa: EmpresaId,
    estadiaId: string,
    en: Date,
  ): Promise<readonly TramoDeNoches[]>;
  /** Lo que impide volver atrás una entrada o una salida: una factura de la estadía que sigue valiendo, o un cobro hecho al salir sin anular. */
  trabasDeEntradaOSalida(
    empresa: EmpresaId,
    estadiaId: string,
  ): Promise<Readonly<{ facturaVigente: boolean; cobroAlSalir: boolean }>>;
  /** Lo que queda cargado: consumos del bar sin anular, y cobros sin anular hechos desde la entrada (la seña de antes de llegar no cuenta). */
  cargadoDesdeLaEntrada(
    empresa: EmpresaId,
    estadiaId: string,
    entradaEn: Date,
  ): Promise<Readonly<{ consumos: boolean; cobros: boolean }>>;
  /** ¿Hay un bloqueo vigente sobre esa habitación en alguna noche de `[desde, hasta)`? */
  hayBloqueoEn(
    empresa: EmpresaId,
    habitacionId: string,
    desde: string,
    hasta: string,
  ): Promise<boolean>;
  /** ¿Entró o salió plata, se facturó o cambió el precio desde ese momento? */
  huboMovimientosDesde(empresa: EmpresaId, estadiaId: string, desde: Date): Promise<boolean>;
  /** Vuelve la estadía al estado anterior. `false` si no estaba como se esperaba. */
  volverAtras(
    empresa: EmpresaId,
    estadiaId: string,
    hecha: AccionHecha,
    salida: Readonly<{ salida: string; habitacionId: string }> | null,
  ): Promise<boolean>;
}
