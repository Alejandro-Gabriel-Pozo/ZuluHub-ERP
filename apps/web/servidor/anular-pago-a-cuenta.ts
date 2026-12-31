import "server-only";
import { anularUnPagoACuenta } from "../../../src/composicion/cuenta-del-proveedor-web";
import type { ResultadoDeCuenta } from "../ui/plantillas/compras/cuenta/resultado-de-cuenta";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { terminar, textoDe } from "./cuenta-del-proveedor";
import { anularConEleccionDeCaja } from "./devolucion-en-caja";
import { dependenciasDeSesion } from "./sesion";

/** «Anular» un pago a cuenta o un anticipo; con su caja ya cerrada, la hoja manda además dónde entra el efectivo (A-116). El pago y la clave los liga la página. */
export async function anularElPagoACuentaDelProveedor(
  pagoId: string,
  clave: string,
  ruta: string,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  const r = await anularConEleccionDeCaja(datos, (eleccion, alPedir) =>
    conLaEmpresa((contexto) =>
      anularUnPagoACuenta(
        {
          casosDeUso: web.casosDeUsoDeCompras,
          consultas: web.consultasDeCompras,
          respuesta: dependenciasDeSesion.respuesta,
        },
        contexto,
        { clave, pagoId, motivo: textoDe(datos, "motivo"), ...eleccion },
        alPedir,
      ),
    ),
  );
  return "estado" in r ? r : terminar(r.respuesta, ruta);
}
