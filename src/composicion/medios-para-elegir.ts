import type { MedioParaCorregir } from "../capacidades/experiencia/vista-del-cierre";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  cuentaAdmitidaPorMedio,
  TIPOS_DE_CUENTA,
  TIPOS_DE_MEDIO,
  type TipoDeCuenta,
  type TipoDeMedio,
} from "../modulos/caja/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { Web } from "./web";

/**
 * Los medios de pago activos y, de cada uno, las cuentas activas de la sucursal que admite. Lo usan «Corregir medio» del cierre del día e «Ingreso de dinero»: una sola regla para lo que se ofrece
 * (lo que se PERMITE: un tipo de medio o de cuenta que no se conoce no se ofrece). El servidor vuelve a validar el par al escribir.
 */
type ConsultasDeMedios = Pick<
  ReturnType<Web["consultasDeCaja"]>,
  "listarMediosDePago" | "listarCuentasDeCobro"
>;

const esTipoDeMedio = (tipo: string): tipo is TipoDeMedio =>
  (TIPOS_DE_MEDIO as readonly string[]).includes(tipo);
const esTipoDeCuenta = (tipo: string): tipo is TipoDeCuenta =>
  (TIPOS_DE_CUENTA as readonly string[]).includes(tipo);

export async function mediosParaElegir(
  consultas: ConsultasDeMedios,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<readonly MedioParaCorregir[], unknown>> {
  const listaDeMedios = await consultas.listarMediosDePago(contexto, {});
  if (!listaDeMedios.ok) return err(listaDeMedios.error);
  const listaDeCuentas = await consultas.listarCuentasDeCobro(contexto, { sucursalId });
  if (!listaDeCuentas.ok) return err(listaDeCuentas.error);
  return ok(
    listaDeMedios.valor.medios.flatMap((medio) => {
      if (!medio.activo || !esTipoDeMedio(medio.tipo)) return [];
      const tipoDeMedio = medio.tipo;
      return [
        {
          medioDePagoId: medio.id,
          tipo: medio.tipo,
          nombre: medio.nombre,
          cuentas: listaDeCuentas.valor.cuentas
            .filter(
              (cuenta) =>
                cuenta.activa &&
                esTipoDeCuenta(cuenta.tipo) &&
                cuentaAdmitidaPorMedio(tipoDeMedio, cuenta.tipo),
            )
            .map((cuenta) => ({ cuentaDeCobroId: cuenta.id, nombre: cuenta.nombre })),
        },
      ];
    }),
  );
}
