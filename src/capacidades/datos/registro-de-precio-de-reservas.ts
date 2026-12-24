import type { ClaveAccion } from "../modulos/catalogo";
import type { DefinicionDeDato } from "./tipos-de-datos";

/** Los datos de «Editar» y «Quitar» el precio de una noche en la ficha de la reserva (ver `registro.ts`, que los suma). */
const VENTANAS_DEL_PRECIO = "apps/web/ui/plantillas/reservas/VentanasDelPrecio.cliente.tsx";
const DEL_PRECIO = (
  ficha: string,
  para: string,
  ponerPor: readonly [ClaveAccion, ...ClaveAccion[]] = ["estadias.ajustar_precio"],
): DefinicionDeDato => ({
  ficha,
  propositos: [
    {
      para,
      fuente:
        "arquitectura/decisiones/autorizaciones-del-dueno.md (A-63: cortesías con motivo y registro; DEC-RES-058 y 068); quién: Gerente y Administrador (o el rol al que el gerente delegue)",
    },
  ],
  consumidores: [VENTANAS_DEL_PRECIO],
  ponerPor,
  requiere: { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] },
});

export const DATOS_DEL_PRECIO_DE_RESERVAS = {
  "importe-de-un-concepto-de-la-noche": DEL_PRECIO(
    "src/primitivas/dinero/forma-del-importe.ts",
    "El importe de un concepto de una noche al corregirlo: texto decimal con punto y hasta dos decimales.",
  ),
  "motivo-del-precio": DEL_PRECIO(
    "src/primitivas/texto/motivo-de-precio.ts",
    "Por qué se corrige o se quita un precio, o por qué se regala la noche: obligatorio, de 1 a 200 caracteres.",
    ["estadias.ajustar_precio", "estadias.dar_cortesia"],
  ),
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
