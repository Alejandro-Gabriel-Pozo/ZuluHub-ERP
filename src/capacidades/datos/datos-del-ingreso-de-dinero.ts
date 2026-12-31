/** Los datos propios de «Ingreso de dinero» (DEC-CAJ-136), en su archivo para que el de caja no pase de 400 líneas; `DATOS_DE_CAJA` los incluye. */
const FORMULARIO = "apps/web/ui/plantillas/caja/FormularioDeIngresoDeDinero.cliente.tsx";
/** La hoja «Devolver» de un ingreso (DEC-CAJ-138); y, para el medio y la cuenta, las pantallas que los eligen fuera de la venta: el ingreso, su devolución, la salida (DEC-CAJ-166) y la diferencia de un día cerrado. */
export const DEV_INGRESO = "apps/web/ui/plantillas/caja/HojaDeDevolverElIngreso.cliente.tsx";
export const INGRESO = [
  FORMULARIO,
  DEV_INGRESO,
  "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
  "apps/web/ui/plantillas/cierre/RegistrarDiferencia.cliente.tsx",
] as const;
const INGRESO_DATO = (ficha: string, para: string) =>
  ({
    ficha,
    propositos: [
      {
        para,
        fuente:
          "Pedernal-docs 11-especificaciones/briefs/ventas/DISENO-ingreso-y-salida-de-dinero-y-cobro-en-partes.md; pantalla aceptada por Padre por delegación el 23/12/2026 (DEC-CAJ-136)",
      },
    ],
    consumidores: [FORMULARIO],
    ponerPor: ["ingresos_de_dinero.registrar"],
    requiere: { modulo: "caja", estadoDeEmpresa: ["ACTIVE"] },
  }) as const;

export const DATOS_DEL_INGRESO_DE_DINERO = {
  "importe-del-ingreso-de-dinero": INGRESO_DATO(
    "src/modulos/caja/dominio/importes.ts",
    "Importe en pesos, positivo, de un ingreso de dinero a la caja sin ticket ni factura.",
  ),
  "concepto-del-ingreso-de-dinero": INGRESO_DATO(
    "src/modulos/caja/dominio/movimiento-de-dinero.ts",
    "Por qué se cobró, opcional, de un ingreso de dinero.",
  ),
  "quien-pago-el-ingreso-de-dinero": INGRESO_DATO(
    "src/modulos/caja/dominio/movimiento-de-dinero.ts",
    "Nombre escrito de quien pagó un ingreso de dinero; opcional (sin dato se pide confirmar y queda «sin identificar»).",
  ),
} as const;
