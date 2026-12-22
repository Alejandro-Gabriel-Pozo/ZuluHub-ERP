/** Los datos de la caja fuerte (E1b-1), en su archivo para que el de caja no pase de 400 líneas: solo cambia la ubicación; `DATOS_DE_CAJA` los incluye. */
const REQUIERE_CAJA = { modulo: "caja", estadoDeEmpresa: ["ACTIVE"] } as const;
const PLANTILLAS = "apps/web/ui/plantillas/caja";
const CAJA_FUERTE_DATO = (
  ficha: string,
  para: string,
  archivo: string,
  ponerPor: "caja_fuerte.administrar" | "caja_fuerte.traspasar",
) =>
  ({
    ficha,
    propositos: [
      {
        para,
        fuente:
          "El dueño, 22/12/2026 («Sí, pasemos la caja fuerte a la app»; DEC-CAJ-127 y DEC-CAJ-129); pantalla aceptada por Padre por delegación (Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila 174)",
      },
    ],
    consumidores: [`${PLANTILLAS}/${archivo}`],
    ponerPor: [ponerPor],
    requiere: REQUIERE_CAJA,
  }) as const;

export const DATOS_DE_CAJA_FUERTE = {
  "nombre-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/configuracion.ts",
    "Nombre de una caja fuerte nueva de la sucursal elegida.",
    "AltaDeCajaFuerte.cliente.tsx",
    "caja_fuerte.administrar",
  ),
  "importe-de-saldo-inicial-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/importes.ts",
    "Importe en pesos, cero o más, que hay en la caja fuerte al empezar a usar la app.",
    "FormularioDeSaldoInicial.cliente.tsx",
    "caja_fuerte.administrar",
  ),
  "motivo-de-saldo-inicial-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/texto.ts",
    "Motivo, obligatorio, del saldo inicial de una caja fuerte.",
    "FormularioDeSaldoInicial.cliente.tsx",
    "caja_fuerte.administrar",
  ),
  "caja-del-traspaso-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/primitivas/identificadores/marca.ts",
    "Caja con sesión abierta desde la que se traspasa, cuando la sucursal tiene más de una.",
    "FormularioDeTraspaso.cliente.tsx",
    "caja_fuerte.traspasar",
  ),
  "importe-de-traspaso-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/importes.ts",
    "Importe en pesos, positivo, que se guarda en la caja fuerte o se saca de ella.",
    "FormularioDeTraspaso.cliente.tsx",
    "caja_fuerte.traspasar",
  ),
  "motivo-de-traspaso-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/texto.ts",
    "Motivo, obligatorio, de un traspaso entre la caja y la caja fuerte.",
    "FormularioDeTraspaso.cliente.tsx",
    "caja_fuerte.traspasar",
  ),
  "importe-contado-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/importes.ts",
    "Importe en pesos, cero o más, que hay de verdad en la caja fuerte al contarla.",
    "FormularioDeConteo.cliente.tsx",
    "caja_fuerte.administrar",
  ),
  "motivo-de-conteo-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/texto.ts",
    "Motivo de un conteo de la caja fuerte; obligatorio si lo contado no coincide con el saldo.",
    "FormularioDeConteo.cliente.tsx",
    "caja_fuerte.administrar",
  ),
  "motivo-de-anulacion-de-traspaso-de-caja-fuerte": CAJA_FUERTE_DATO(
    "src/modulos/caja/dominio/texto.ts",
    "Motivo, obligatorio, de la anulación de un traspaso con la caja fuerte.",
    "HistorialDeCajaFuerte.cliente.tsx",
    "caja_fuerte.traspasar",
  ),
} as const;
