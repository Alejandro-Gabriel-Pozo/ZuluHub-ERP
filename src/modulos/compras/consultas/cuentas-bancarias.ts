import { ok } from "../../../primitivas/resultado/resultado";
import {
  cuentaBancariaDentro,
  estadoDeLaCuentaDentro,
  type CuentaBancariaDelProveedor,
  type EstadoDeLaCuenta,
} from "../casos-de-uso/lectura-de-cuenta-bancaria";
import type { Lector } from "./comun";

export type { CuentaBancariaDelProveedor, EstadoDeLaCuenta };

/**
 * Las consultas de la cuenta bancaria del proveedor (0281). Los NÚMEROS solo salen con `cuentas_bancarias.gestionar` (y alcance sobre todas las sucursales); el estado y qué proveedores no tienen cuenta los lee
 * quien ve las facturas de proveedores, para avisar al cargar una factura, sin ningún número.
 */
export function armarConsultasDeCuentasBancarias(leer: Lector) {
  return {
    cuentaBancariaDelProveedor(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId: string }>,
    ) {
      return leer(contexto, ["cuentas_bancarias.gestionar"] as const, (tx) =>
        cuentaBancariaDentro(tx, contexto, entrada.proveedorId),
      ).then((r) => (r.ok ? r.valor : r));
    },
    estadoDeLaCuentaBancaria(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId: string }>,
    ) {
      return leer(contexto, ["comprobantes_de_proveedor.ver"] as const, async (tx) =>
        ok(await estadoDeLaCuentaDentro(tx, contexto, entrada.proveedorId)),
      ).then((r) => (r.ok ? r.valor : r));
    },
    proveedoresConCuentaBancaria(contexto: Parameters<Lector>[0]) {
      return leer(contexto, ["comprobantes_de_proveedor.ver"] as const, async (tx) =>
        ok(await tx.cuentasBancarias.proveedoresConCuenta(contexto.empresaId)),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
