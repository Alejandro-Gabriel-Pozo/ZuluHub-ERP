import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId, type PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { horaParaMostrar } from "../../../primitivas/tiempo/instante-para-mostrar";
import { idDerivado } from "../../ventas/publico";
import { huellaDeFotoDePrecuenta } from "../dominio/huella";
import type { FotoDePrecuenta } from "../dominio/precuenta";
import { exigirAlcance } from "./comun";
import type { TxDeComandas } from "./contrato";
import { crearTrabajoOriginalEnTx, trabajoIdDelDocumento } from "./envios";
import type { ErrorDeComandas } from "./errores";

// El papel, para las consultas (una consulta llega al dominio por acá).
export { documentoDePrecuenta } from "../dominio/precuenta";

export type EntradaDeRegistrarPrecuenta = Readonly<{
  /** La del clic de quien imprime: repetirla devuelve la misma precuenta y el mismo trabajo. */
  claveIdempotencia: string;
  sucursalId: string;
  cuentaId: string;
  foto: FotoDePrecuenta;
}>;

export type SalidaDeRegistrarPrecuenta = Readonly<{
  precuentaId: string;
  /** 1 la primera de la cuenta. */
  numero: number;
  trabajoId: string;
  sinImpresora: boolean;
  yaExistia: boolean;
}>;

/**
 * Guarda la foto de una impresión y crea su trabajo, DENTRO de la transacción del llamador (que ya autorizó, bloqueó la cuenta y armó la foto). El
 * número sale bajo ese bloqueo: dos impresiones a la vez de la misma cuenta se turnan y quedan 1 y 2.
 */
export async function registrarPrecuentaEnTx(
  tx: TxDeComandas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeRegistrarPrecuenta,
): Promise<Resultado<SalidaDeRegistrarPrecuenta, ErrorDeComandas>> {
  const { empresaId } = contexto;
  const alcance = await exigirAlcance(tx, contexto, sucursalId(entrada.sucursalId));
  if (!alcance.ok) return alcance;
  const previa = await tx.precuentas.porClave(empresaId, entrada.claveIdempotencia);
  if (previa !== null) {
    if (previa.cuentaId !== entrada.cuentaId) return err("CLAVE_REUTILIZADA");
    const trabajo = await tx.impresion.trabajoOriginalDe(empresaId, "PRECUENTA", previa.id);
    return ok({
      precuentaId: previa.id,
      numero: previa.numero,
      trabajoId: trabajo?.id ?? trabajoIdDelDocumento(empresaId, "PRECUENTA", previa.id),
      sinImpresora: trabajo === null || trabajo.impresoraId === null,
      yaExistia: true,
    });
  }
  const ultima = await tx.precuentas.ultimaDeCuenta(empresaId, entrada.cuentaId);
  const numero = (ultima?.numero ?? 0) + 1;
  const huella = huellaDeFotoDePrecuenta(entrada.foto);
  const id = idDerivado("comandas.precuenta", empresaId, entrada.claveIdempotencia);
  await tx.precuentas.insertar(empresaId, {
    id,
    sucursalId: entrada.sucursalId,
    cuentaId: entrada.cuentaId,
    numero,
    total: entrada.foto.total,
    pagado: entrada.foto.pagado,
    huella,
    // Misma cuenta que la anterior: «Reimpresión». Cambiada: «Reemplaza a la cuenta de las 21:40.», con la hora de aquella (dueño, 25/12/2026; DEC-VEN-152).
    foto: {
      ...entrada.foto,
      reimpresion: ultima?.huella === huella,
      reemplazaALasDe:
        ultima === null || ultima.huella === huella
          ? null
          : horaParaMostrar(ultima.solicitadaEn.toISOString()),
    },
    clave: entrada.claveIdempotencia,
    solicitadaPor: persona,
    solicitadaEn: contexto.ahora,
  });
  const trabajo = await crearTrabajoOriginalEnTx(tx, contexto, persona, {
    sucursalId: entrada.sucursalId,
    documentoTipo: "PRECUENTA",
    documentoId: id,
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "PRECUENTA_IMPRESA",
    entidad: "precuenta",
    entidadId: id,
    despues: {
      cuentaId: entrada.cuentaId,
      numero,
      total: entrada.foto.total,
      pagado: entrada.foto.pagado,
      ...(entrada.foto.aCuenta === undefined ? {} : { aCuenta: entrada.foto.aCuenta }),
      trabajoId: trabajo.trabajoId,
    },
  });
  return ok({
    precuentaId: id,
    numero,
    trabajoId: trabajo.trabajoId,
    sinImpresora: trabajo.impresoraId === null,
    yaExistia: false,
  });
}
