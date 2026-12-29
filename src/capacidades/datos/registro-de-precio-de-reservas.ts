import type { ClaveAccion } from "../modulos/catalogo";
import type { DefinicionDeDato } from "./tipos-de-datos";

/** Los datos de «Poner precio» y de «Editar» y «Quitar» el precio de una noche en la ficha de la reserva (ver `registro.ts`, que los suma). */
const VENTANAS_DEL_PRECIO = "apps/web/ui/plantillas/reservas/VentanasDelPrecio.cliente.tsx";
const VENTANA_DE_PONER = "apps/web/ui/plantillas/reservas/VentanaDePonerPrecio.cliente.tsx";
const DEL_PRECIO = (
  ficha: string,
  para: string,
  ponerPor: readonly [ClaveAccion, ...ClaveAccion[]] = ["estadias.ajustar_precio"],
  consumidor = VENTANAS_DEL_PRECIO,
): DefinicionDeDato => ({
  ficha,
  propositos: [
    {
      para,
      fuente:
        "arquitectura/decisiones/autorizaciones-del-dueno.md (A-63: cortesías con motivo y registro; DEC-RES-058 y 068); quién: Gerente y Administrador (o el rol al que el gerente delegue)",
    },
  ],
  consumidores: [consumidor],
  ponerPor,
  requiere: { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] },
});

export const DATOS_DEL_PRECIO_DE_RESERVAS = {
  "tarifa-del-precio": DEL_PRECIO(
    "src/primitivas/identificadores/marca.ts",
    "Con qué se le pone precio a las noches que no lo tienen: una tarifa de la sucursal o «a mano».",
    ["estadias.pactar_precio", "estadias.ajustar_precio"],
    VENTANA_DE_PONER,
  ),
  "total-escrito-a-mano": DEL_PRECIO(
    "src/primitivas/dinero/forma-del-importe.ts",
    "El total de las noches sin precio cuando se escribe a mano: texto decimal con punto y hasta dos decimales.",
    ["estadias.ajustar_precio"],
    VENTANA_DE_PONER,
  ),
  "importe-de-un-concepto-de-la-noche": DEL_PRECIO(
    "src/primitivas/dinero/forma-del-importe.ts",
    "El importe de un concepto de una noche al corregirlo: texto decimal con punto y hasta dos decimales.",
  ),
  "motivo-del-precio": {
    ...DEL_PRECIO(
      "src/primitivas/texto/motivo-de-precio.ts",
      "Por qué se corrige o se quita un precio, por qué se regala la noche o por qué se le pone precio después de la salida: obligatorio, de 1 a 200 caracteres.",
      ["estadias.ajustar_precio", "estadias.dar_cortesia"],
    ),
    consumidores: [VENTANAS_DEL_PRECIO, VENTANA_DE_PONER],
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
