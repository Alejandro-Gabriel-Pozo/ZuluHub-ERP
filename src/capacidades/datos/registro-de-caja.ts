import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos del módulo caja (medios de pago, cuentas de cobro y cajas) del registro de datos (ver `registro.ts`), en su propio archivo para que dos ramas que suman datos de módulos distintos no toquen
 * las mismas líneas: solo cambia la ubicación, ningún dato ni consumidor. Un dato no puede estar en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`).
 */

const REQUIERE_CAJA = { modulo: "caja", estadoDeEmpresa: ["ACTIVE"] } as const;
const MEDIOS_FORMULARIO = "apps/web/ui/plantillas/caja/FormularioDeMedio.cliente.tsx";
const MEDIOS_PROPOSITO_NOMBRE: Proposito = {
  para: "Nombre propio, opcional, de un medio de pago al agregarlo o editarlo (pantalla «Medios de pago»).",
  fuente:
    "Pedernal-docs/11-especificaciones/caja-y-cobros.md §B.6 (medio de pago: el nombre es opcional, la pantalla usa el vocabulario del tipo) y la maqueta aprobada el 09/11/2026 (`medios.html`, carpeta de prototipos de Pedernal-docs 10-ux-ui)",
};
const CUENTA_FORMULARIO = "apps/web/ui/plantillas/caja/FormularioDeCuenta.cliente.tsx";
const CAJA_FORMULARIO = "apps/web/ui/plantillas/caja/FormularioDeCaja.cliente.tsx";
const MAQUETA_DE_MEDIOS =
  "la maqueta aprobada el 09/11/2026 (`medios.html`, carpeta de prototipos de Pedernal-docs 10-ux-ui)";
const CUENTA_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente: `Pedernal-docs/11-especificaciones/caja-y-cobros.md §B.6 (cuenta de cobro) y ${MAQUETA_DE_MEDIOS}`,
});
const CAJA_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente: `Pedernal-docs/11-especificaciones/caja-y-cobros.md §B.6 (caja) y ${MAQUETA_DE_MEDIOS}`,
});
const MEDIOS_DATOS_FORMULARIO = "apps/web/ui/plantillas/caja/FormularioDeDatosDelMedio.cliente.tsx";
const MODAL_DE_CORREGIR_MEDIO = "apps/web/ui/plantillas/cierre/ModalDeCorregirMedio.cliente.tsx";
/** Los propósitos que el cierre del día suma a los datos del cobro que ya son de caja: un dato, una definición (los consumidores y propósitos de las dos pantallas viven juntos). */
const CORRECCION_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/conceptos/pantalla-cierre-del-dia.md §3 y la maqueta aceptada `cierre-del-dia.html` (decisiones del dueño, DDD:175 y DDD:183)",
});
const APERTURA = "apps/web/ui/plantillas/caja/FormularioDeApertura.cliente.tsx";
const CIERRE = "apps/web/ui/plantillas/caja/FormularioDeCierre.cliente.tsx";
/**
 * La pantalla «Caja» del mostrador: sus formularios de apertura y cierre los pide `caja.html` (maqueta aprobada, `vAbrir` y `vCierre`, carpeta de prototipos de Pedernal-docs 10-ux-ui) y lo fija
 * `e3-caja-y-cobros-especificacion.md` §3.2 (abrir, contar y cerrar) y §3.9; los textos y la pantalla los aceptó el dueño el 15/11/2026 (`decisiones-del-dueno-2026-11.md`, filas del 15/11/2026: textos aceptados
 * y «Aceptado por el orquestador, por delegación (filas 173 y 174): maqueta del cierre…», decisión 175).
 */
const MOSTRADOR_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/e3-caja-y-cobros-especificacion.md §3.2 y §3.9, la maqueta aprobada `caja.html` (carpeta de prototipos de Pedernal-docs 10-ux-ui) y 11-especificaciones/decisiones-del-dueno-2026-11.md (filas del 15/11/2026: textos aceptados por el dueño y delegación de las filas 173 y 174)",
});
const HOJA_DE_DEVOLVER = "apps/web/ui/plantillas/tickets-del-dia/HojaDeDevolver.cliente.tsx";
const HOJA_DE_ANULAR_DEVOLUCION =
  "apps/web/ui/plantillas/tickets-del-dia/HojaDeAnularDevolucion.cliente.tsx";
const DEVOLUCION_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/escaleras/b-caja-cobros-y-correcciones.md §3.2 (escalera «devolver dinero», D2) y 11-especificaciones/caja-y-cobros.md (devoluciones.registrar: gerente y administrador); la hoja en la ficha del ticket es el SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026",
});
const MEDIOS_PROPOSITO_TIPO: Proposito = {
  para: "Tipo de un medio de pago, de una lista cerrada, al agregarlo (pantalla «Medios de pago»); no se cambia después.",
  fuente:
    "Pedernal-docs/11-especificaciones/caja-y-cobros.md §B.6 (medio de pago: lista cerrada de tipos) y la maqueta aprobada el 09/11/2026 (`medios.html`, carpeta de prototipos de Pedernal-docs 10-ux-ui)",
};

// La hoja de cobro del mostrador (módulo ventas) CONSUME estos dos datos, que son de caja (dueño, 17/11/2026, fila 247 de
// `decisiones-del-dueno-2026-11.md`, punto 1: «medio de cobro» y «cuenta de cobro» van bajo el módulo caja; ventas los consume).
const COBRAR_A_CUENTA =
  "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCobrarACuenta.cliente.tsx";
const COBRO_FILA = "apps/web/ui/plantillas/cobrar/FilaDeCobro.cliente.tsx";
const COBRO_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/conceptos/pantalla-cobrar.md §2 y servidor-del-mostrador-minimo.md §7; la maqueta de venta rápida `venta-rapida-v4.html` (zona cobro, carpeta de prototipos de Pedernal-docs 10-ux-ui); fila 247 (punto 1) de 11-especificaciones/decisiones-del-dueno-2026-11.md",
});

/** La pantalla «Salida de dinero» (maqueta M2 `salida-de-dinero.html`, decisiones del 18/11 y 26/11/2026 sobre el acto de ingreso y salida de dinero): sus campos y los de su hoja «Anular». */
const SALIDA = "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx";
const ANULAR_SALIDA = "apps/web/ui/plantillas/caja/HojaDeAnularLaSalida.cliente.tsx";
const SALIDA_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs 10-ux-ui, maqueta salida-de-dinero.html (M2) y 11-especificaciones/briefs/ventas/DISENO-ingreso-y-salida-de-dinero-y-cobro-en-partes.md",
});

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

export const DATOS_DE_CAJA = {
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
  "nombre-de-medio-de-pago": {
    // SUPUESTO (DEC-0342): la ficha es el dominio de caja, que ya tiene el largo y el conjunto permitido del nombre del medio; no se movió a `primitivas/`
    // (cambio mayor que el de este tramo). Revertirlo es mover `nombreDeMedioValido` a una primitiva y apuntar esta ruta a ella.
    ficha: "src/modulos/caja/dominio/configuracion.ts",
    propositos: [MEDIOS_PROPOSITO_NOMBRE],
    consumidores: [MEDIOS_FORMULARIO],
    ponerPor: ["medios_de_pago.crear", "medios_de_pago.editar"],
    requiere: REQUIERE_CAJA,
  },
  "tipo-de-medio-de-pago": {
    ficha: "src/modulos/caja/estados.ts",
    propositos: [MEDIOS_PROPOSITO_TIPO],
    consumidores: [MEDIOS_FORMULARIO],
    ponerPor: ["medios_de_pago.crear"],
    requiere: REQUIERE_CAJA,
  },
  // Un solo dato con cinco campos (uno por dato del cobro): el conjunto vive una vez, en `DATOS_DEL_COBRO` (estados.ts). Hoy solo «aparece / no aparece»; el selector «Opcional / Obligatorio»
  // (T4b) amplía este mismo dato cuando exista «obligatorio» en el servidor.
  "estado-de-dato-del-cobro-del-medio": {
    ficha: "src/modulos/caja/estados.ts",
    propositos: [
      {
        para: "Si cada dato que el tipo del medio admite (cupón, últimos 4 dígitos, marca, cuotas, DNI) aparece al cobrar con ese medio (pantalla «Datos que se piden al cobrar»).",
        fuente:
          "Pedernal-docs/11-especificaciones/parametrizacion-de-medios-de-pago.md §3.4 (T4a) y la maqueta aprobada el 09/11/2026 (`datos-cobro.html`, ajustada el 15/11, carpeta de prototipos de Pedernal-docs 10-ux-ui)",
      },
    ],
    consumidores: [MEDIOS_DATOS_FORMULARIO],
    ponerPor: ["medios_de_pago.editar"],
    requiere: REQUIERE_CAJA,
  },
  "nombre-de-cuenta-de-cobro": {
    // Misma ficha que el nombre del medio (SUPUESTO, DEC-0342): el dominio de caja tiene el largo y el conjunto permitido de cada nombre.
    ficha: "src/modulos/caja/dominio/configuracion.ts",
    propositos: [
      CUENTA_PROPOSITO(
        "Nombre de una cuenta de cobro al agregarla o editarla (pantalla «Cuentas de cobro»).",
      ),
    ],
    consumidores: [CUENTA_FORMULARIO],
    ponerPor: ["cuentas_de_cobro.crear", "cuentas_de_cobro.editar"],
    requiere: REQUIERE_CAJA,
  },
  "tipo-de-cuenta-de-cobro": {
    ficha: "src/modulos/caja/estados.ts",
    propositos: [
      CUENTA_PROPOSITO(
        "Tipo de una cuenta de cobro (terminal, QR o cuenta bancaria), de una lista cerrada, al agregarla; no se cambia después.",
      ),
    ],
    consumidores: [CUENTA_FORMULARIO],
    ponerPor: ["cuentas_de_cobro.crear"],
    requiere: REQUIERE_CAJA,
  },
  "identificador-de-cuenta-de-cobro": {
    ficha: "src/modulos/caja/dominio/configuracion.ts",
    propositos: [
      CUENTA_PROPOSITO(
        "Identificador opcional de una cuenta de cobro (número de terminal o alias, nunca una clave) al agregarla o editarla.",
      ),
    ],
    consumidores: [CUENTA_FORMULARIO],
    ponerPor: ["cuentas_de_cobro.crear", "cuentas_de_cobro.editar"],
    requiere: REQUIERE_CAJA,
  },
  "sucursal-de-cuenta-de-cobro": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      CUENTA_PROPOSITO(
        "Sucursal a la que pertenece una cuenta de cobro: una sola, siempre elegida, al agregarla o editarla.",
      ),
    ],
    consumidores: [CUENTA_FORMULARIO],
    ponerPor: ["cuentas_de_cobro.crear", "cuentas_de_cobro.editar"],
    requiere: REQUIERE_CAJA,
  },
  "nombre-de-caja": {
    ficha: "src/modulos/caja/dominio/configuracion.ts",
    propositos: [
      CAJA_PROPOSITO(
        "Nombre de una caja de la sucursal al agregarla o editarla (pantalla «Cajas»).",
      ),
    ],
    consumidores: [CAJA_FORMULARIO],
    ponerPor: ["cajas.crear", "cajas.editar"],
    requiere: REQUIERE_CAJA,
  },
  // Pantalla «Caja» del mostrador. El importe se tipea sin signo (`CampoImporte`) y viaja como texto decimal; el tope, los decimales y el signo que admite cada operación los decide el dominio
  // de caja dentro de la transacción (`importeDeEntrada`, `importes.ts`): la regla vive ahí una vez.
  "importe-de-fondo-inicial": {
    ficha: "src/modulos/caja/dominio/importes.ts",
    propositos: [
      MOSTRADOR_PROPOSITO(
        "Fondo inicial de una caja al abrirla (pantalla «Caja»): importe en pesos, cero o más; entra como un movimiento «fondo inicial» que no se anula.",
      ),
    ],
    consumidores: [APERTURA],
    ponerPor: ["sesiones_caja.abrir"],
    requiere: REQUIERE_CAJA,
  },
  "cantidad-de-billetes": {
    // Entero de 0 a `CANTIDAD_MAXIMA_DE_BILLETES` por cada denominación de `DENOMINACIONES_DE_BILLETES`; vacío es «sin billetes de ese valor» (la pantalla lo suma como cero).
    ficha: "src/modulos/caja/dominio/arqueo.ts",
    propositos: [
      MOSTRADOR_PROPOSITO(
        "Cantidad de billetes de una denominación al contar el efectivo en el cierre de caja (el efectivo se cuenta siempre por billetes y monedas).",
      ),
    ],
    consumidores: [CIERRE],
    ponerPor: ["sesiones_caja.cerrar"],
    requiere: REQUIERE_CAJA,
  },
  "importe-de-monedas-contadas": {
    ficha: "src/modulos/caja/dominio/arqueo.ts",
    propositos: [
      MOSTRADOR_PROPOSITO(
        "Total de las monedas contadas, como un solo importe en pesos, al contar el efectivo en el cierre de caja; vacío es «sin monedas».",
      ),
    ],
    consumidores: [CIERRE],
    ponerPor: ["sesiones_caja.cerrar"],
    requiere: REQUIERE_CAJA,
  },
  "importe-contado-de-medio": {
    ficha: "src/modulos/caja/dominio/arqueo.ts",
    propositos: [
      MOSTRADOR_PROPOSITO(
        "Total contado de un medio que no es efectivo (con su cuenta de cobro, si la tiene) en el cierre de caja; sin total escrito, el medio queda «sin declarar» o «conforme».",
      ),
    ],
    consumidores: [CIERRE],
    ponerPor: ["sesiones_caja.cerrar"],
    requiere: REQUIERE_CAJA,
  },
  "observacion-de-cierre-de-caja": {
    // Opcional; misma lista de permitidos y mismo largo que el motivo (`observacionOpcional`, `caja/dominio/texto.ts`; la base: `sesion_caja_observacion_ck`).
    ficha: "src/modulos/cierre/dominio/explicacion.ts",
    propositos: [MOSTRADOR_PROPOSITO("Observación, opcional, al cerrar una caja.")],
    consumidores: [CIERRE],
    ponerPor: ["sesiones_caja.cerrar"],
    requiere: REQUIERE_CAJA,
  },
  "medio-de-cobro": {
    // Sin primitiva: es la elección de uno de los medios activos que el servidor ofrece para la caja (lista cerrada, como `eleccion-de-opcion-de-venta`).
    ficha: "src/modulos/caja/cobrar/opciones-de-cobro.ts",
    propositos: [
      COBRO_PROPOSITO(
        "Medio de pago de cada fila de la hoja de cobro, de entre los medios activos que el servidor ofrece para la caja.",
      ),
      CORRECCION_PROPOSITO(
        "Medio al que pasa un cobro (elección cerrada entre los medios activos de la empresa que ofrece el servidor) en el diálogo «Corregir medio» del cierre del día.",
      ),
      DEVOLUCION_PROPOSITO(
        "Medio por el que se devuelve una parte de lo cobrado de un ticket, además de los del cobro: cualquier medio activo de la empresa, de la lista cerrada que ofrece el servidor, en la hoja «Devolver» (VFCP-10).",
      ),
    ],
    consumidores: [
      "apps/web/ui/componentes/Selector.test.tsx",
      COBRO_FILA,
      COBRAR_A_CUENTA,
      MODAL_DE_CORREGIR_MEDIO,
      HOJA_DE_DEVOLVER,
    ],
    ponerPor: ["tickets.cobrar", "cobros.corregir_medio", "devoluciones.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "cuenta-de-cobro": {
    ficha: "src/modulos/caja/cobrar/opciones-de-cobro.ts",
    propositos: [
      COBRO_PROPOSITO(
        "Cuenta de cobro, opcional, de la fila de cobro, de entre las cuentas activas de la sucursal que el servidor ofrece para ese medio.",
      ),
      CORRECCION_PROPOSITO(
        "Cuenta de cobro de la corrección (elección cerrada entre las cuentas activas de la sucursal que admite el medio, o «Sin cuenta») en el diálogo «Corregir medio» del cierre del día.",
      ),
      DEVOLUCION_PROPOSITO(
        "Cuenta de cobro, opcional, del medio extra por el que se devuelve en la hoja «Devolver» (VFCP-10): las cuentas activas de la sucursal de trabajo que admite ese medio, que ofrece el servidor.",
      ),
    ],
    consumidores: [COBRO_FILA, COBRAR_A_CUENTA, MODAL_DE_CORREGIR_MEDIO, HOJA_DE_DEVOLVER],
    ponerPor: ["tickets.cobrar", "cobros.corregir_medio", "devoluciones.registrar"],
    requiere: REQUIERE_CAJA,
  },
  // Pantalla «Salida de dinero»: el importe se tipea sin signo y viaja como texto decimal (el servidor pone el signo negativo); categoría, tercero, referencia y motivo los valida el dominio una vez.
  "categoria-de-salida-de-dinero": {
    ficha: "src/modulos/caja/dominio/movimiento-de-dinero.ts",
    propositos: [
      SALIDA_PROPOSITO(
        "Categoría de una salida de dinero, de una lista cerrada (retiro del dueño, gasto menor, adelanto de sueldo, propina entregada, otro); la devolución de un cobro no se elige acá.",
      ),
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  // GS-CAJA (dueño, 04/12/2026; DEC-COM-053): con la categoría de gasto la salida se imputa a un rubro de gasto (obligatorio) y a una sucursal (una sola; precargada con la de la caja). El servidor vuelve a validar
  // que el rubro exista, sea de la empresa y esté activo, y que la sucursal sea de la empresa y esté en el alcance de quien carga.
  "rubro-de-salida-de-dinero": {
    ficha: "src/primitivas/texto/nombre-de-rubro-de-gasto.ts",
    propositos: [
      {
        para: "Rubro de gasto con el que se imputa una salida de dinero de gasto menor u otro, elegido entre los rubros activos de la empresa.",
        fuente:
          "Pedernal-docs 11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md y la decisión del dueño del 04/12/2026 (imputación de la salida de dinero por rubro y sucursal, DEC-COM-053)",
      },
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "sucursal-de-salida-de-dinero": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Sucursal a la que se imputa el gasto de una salida de dinero: una sola, precargada con la de la caja y elegida entre las de su alcance.",
        fuente:
          "Pedernal-docs 11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md y la decisión del dueño del 04/12/2026 (imputación de la salida de dinero por rubro y sucursal, DEC-COM-053)",
      },
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "importe-de-salida-de-dinero": {
    ficha: "src/modulos/caja/dominio/importes.ts",
    propositos: [
      SALIDA_PROPOSITO(
        "Importe en pesos, positivo, de una salida de dinero de la caja; el servidor lo guarda como egreso (signo negativo).",
      ),
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "motivo-de-salida-de-dinero": {
    ficha: "src/modulos/caja/dominio/texto.ts",
    propositos: [
      SALIDA_PROPOSITO(
        "Motivo, obligatorio, de una salida de dinero de la caja; en la categoría «otro» lo escribe la persona.",
      ),
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "quien-recibio-la-salida-de-dinero": {
    ficha: "src/modulos/caja/dominio/movimiento-de-dinero.ts",
    propositos: [
      SALIDA_PROPOSITO(
        "Nombre escrito de quien recibió el dinero de una salida; opcional (sin dato se registra igual y queda «sin identificar»; el retiro del dueño no lo pide).",
      ),
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "referencia-de-salida-de-dinero": {
    ficha: "src/modulos/caja/dominio/movimiento-de-dinero.ts",
    propositos: [
      SALIDA_PROPOSITO(
        "Referencia, opcional, de una salida de dinero (por ejemplo, el número de un comprobante).",
      ),
    ],
    consumidores: [SALIDA],
    ponerPor: ["movimientos_caja.registrar_manual", "salidas_de_dinero.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "motivo-de-anulacion-de-movimiento-de-caja": {
    ficha: "src/modulos/caja/dominio/texto.ts",
    propositos: [
      SALIDA_PROPOSITO(
        "Motivo, obligatorio, al anular un movimiento de dinero de la caja (registro espejo, el mismo día): nada se borra.",
      ),
    ],
    consumidores: [ANULAR_SALIDA],
    ponerPor: ["movimientos_caja.anular", "movimientos_caja.anular_de_otros"],
    requiere: REQUIERE_CAJA,
  },
  // La hoja «Devolver» de la ficha del ticket y la de anular una devolución (SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026: devolver lo cobrado de un ticket por el medio con que se cobró). El importe
  // se tipea sin signo (`CampoImporte`), uno por medio cobrado, y viaja como texto decimal; el tope por cobranza, el efectivo que no alcanza y el motivo los decide el dominio de caja y la base.
  "importe-de-devolucion": {
    ficha: "src/modulos/caja/dominio/importes.ts",
    propositos: [
      DEVOLUCION_PROPOSITO(
        "Importe en pesos que se devuelve por cada medio con que se cobró un ticket (y por cada otro medio que se agregue, VFCP-10), en la hoja «Devolver» de su ficha; vacío es «no se devuelve nada por ese medio».",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: ["devoluciones.registrar"],
    requiere: REQUIERE_CAJA,
  },
  "motivo-de-devolucion": {
    ficha: "src/modulos/caja/dominio/texto.ts",
    propositos: [
      DEVOLUCION_PROPOSITO(
        "Motivo, obligatorio, con el que se devuelve lo cobrado de un ticket o se anula esa devolución, en las hojas «Devolver» y «Anular» de su ficha; queda en el movimiento y en la auditoría.",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER, HOJA_DE_ANULAR_DEVOLUCION],
    ponerPor: ["devoluciones.registrar"],
    requiere: REQUIERE_CAJA,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
