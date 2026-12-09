import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  crearLecturaDeLetrasDelEmisor,
  crearLecturaDelTope,
  crearLecturaDePuntosActivos,
  crearRepositorioDeEmisores,
  evaluarTopeDeConsumidorFinal,
  topeVigente,
  type FiscalDb,
  type TopesDb,
} from "../modulos/fiscal/publico";
import type {
  ControlDelTopeDeConsumidorFinal,
  LecturaDeEmisores,
  LecturaDeLetrasDelEmisor,
  LecturaDePuntosDelSistema,
} from "../modulos/venta_sin_emision/publico";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";

/**
 * Lo que «Comprobantes de venta cargados» necesita saber de fiscal dentro de SU transacción, sin importar fiscal (el módulo no lo ve: lo arma la composición, que ve los dos `publico.ts`):
 * qué puntos del sistema están activos (DEC-CVC-014), qué letras puede emitir un emisor en una fecha y si una factura sin identificar llega al tope de consumidor final. Todo es lectura, sobre
 * la MISMA conexión de la transacción (y por eso con el contexto firmado y las políticas por empresa de la base). La regla de cada una vive en fiscal, una sola vez.
 */
export type PiezasDeFiscalParaVentaSinEmision = Readonly<{
  puntosDelSistema: LecturaDePuntosDelSistema;
  letrasDelEmisor: LecturaDeLetrasDelEmisor;
  emisoresDeLaEmpresa: LecturaDeEmisores;
  controlDelTope: ControlDelTopeDeConsumidorFinal;
}>;

type Db = Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0];

export function armarPiezasDeFiscalParaVentaSinEmision(db: Db): PiezasDeFiscalParaVentaSinEmision {
  const lecturaDelTope = crearLecturaDelTope(db.withTables<TopesDb>());
  return {
    puntosDelSistema: crearLecturaDePuntosActivos(db.withTables<FiscalDb>()),
    letrasDelEmisor: crearLecturaDeLetrasDelEmisor(db.withTables<FiscalDb>()),
    emisoresDeLaEmpresa: {
      async listar(empresa) {
        // Primero el principal, después los secundarios (el orden lo da fiscal). Solo salen el id, el CUIT, si es el principal y si está activo.
        const emisores = await crearRepositorioDeEmisores(db.withTables<FiscalDb>()).listar(
          empresa,
        );
        return emisores.map((e) => ({
          id: e.id,
          cuit: e.cuit,
          esPrincipal: e.esPrincipal,
          activo: e.activo,
        }));
      },
    },
    controlDelTope: {
      async evaluar(fecha, totalEnCentavos) {
        const dia = fechaCivilDesdeTexto(fecha);
        // La fecha ya la validó el caso de uso: una inválida acá es un error de programación, no un caso de negocio.
        if (!dia.ok) throw new RangeError("fecha del comprobante inválida para el tope");
        const tope = topeVigente(await lecturaDelTope.versiones(), dia.valor);
        if (tope === null) return "SIN_TOPE";
        return evaluarTopeDeConsumidorFinal(
          { documento: { tipo: "SIN_IDENTIFICAR" } },
          "FACTURA",
          totalEnCentavos,
          tope,
        );
      },
    },
  };
}
