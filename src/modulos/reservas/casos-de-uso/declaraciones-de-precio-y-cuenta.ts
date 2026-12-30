const DEL_PRECIO = "test/integracion/reservas-precio.test.ts";
const DE_LA_CUENTA = "test/integracion/reservas-cuenta.test.ts";

/** Las declaraciones del precio pactado y de la cuenta de la estadía (T3 y T4); `declaraciones.ts` las suma a las del módulo. */
export const PRECIO_Y_CUENTA = {
  pactarPrecio: {
    accion: "estadias.pactar_precio",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DEL_PRECIO,
        it: "pactar dos veces con la misma clave deja un solo juego de renglones y una auditoría; con otro pedido, CLAVE_REUTILIZADA",
      },
    },
  },
  copiarPrecioPactado: {
    accion: "estadias.pactar_precio",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DEL_PRECIO,
        it: "copiar el precio pactado dos veces con la misma clave agrega las noches una sola vez",
      },
    },
  },
  ajustarPrecio: {
    accion: "estadias.ajustar_precio",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DEL_PRECIO,
        it: "ajustar dos veces con la misma clave anula y vuelve a cargar una sola vez; con otro pedido, CLAVE_REUTILIZADA",
      },
    },
  },
  quitarRenglones: {
    accion: "estadias.ajustar_precio",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DEL_PRECIO,
        it: "quitar dos veces con la misma clave quita una sola vez",
      },
    },
  },
  abrirCuentaDeLaEstadia: {
    accion: "folios.abrir",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: DE_LA_CUENTA,
        it: "abrir dos veces la cuenta, con la misma clave o con otra, devuelve la misma sin escribir ni auditar",
      },
    },
  },
  pasarNochesALaCuenta: {
    accion: "estadias.liquidar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: DE_LA_CUENTA,
        it: "pasar dos veces las mismas noches con la misma clave deja un cargo por noche; con otras, CLAVE_REUTILIZADA",
      },
    },
  },
  noPermitirConsumos: {
    accion: "estadias.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/consumos-a-la-habitacion.test.ts",
        it: "C3: pasar a «no» dos veces: la segunda devuelve yaEstaba y no escribe ni audita",
      },
    },
  },
  volverAPermitirConsumos: {
    accion: "estadias.habilitar_consumos",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/consumos-a-la-habitacion.test.ts",
        it: "C4: volver a «sí» pide su permiso, y repetido devuelve yaEstaba",
      },
    },
  },
} as const;
