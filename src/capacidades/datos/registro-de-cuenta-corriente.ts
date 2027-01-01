import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de las pantallas de la cuenta corriente de clientes (CC-5, A2: habilitar, cambiar plazo o límite, suspender y reactivar) del registro de datos (ver `registro.ts`), en su propio archivo.
 * La regla de cada dato vive una vez, en su ficha (el dominio de `cuenta_corriente` o una primitiva); la pantalla solo la espeja con lo que deja escribir y el servidor la vuelve a decidir.
 */

const HABILITAR = "apps/web/ui/plantillas/cuenta-corriente/FormularioDeHabilitarCuenta.cliente.tsx";
const CONDICIONES =
  "apps/web/ui/plantillas/cuenta-corriente/FormularioDeCondicionesDeCuenta.cliente.tsx";
const SUSPENDER = "apps/web/ui/plantillas/cuenta-corriente/FormularioDeSuspenderCuenta.cliente.tsx";
const REACTIVAR = "apps/web/ui/plantillas/cuenta-corriente/FormularioDeReactivarCuenta.cliente.tsx";
const COBRAR_A_CUENTA =
  "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCobrarACuenta.cliente.tsx";
const COBRANZA_A_CUENTA =
  "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCobranzaACuenta.cliente.tsx";
const COBRAR_DEUDA = "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCobrarDeuda.cliente.tsx";
const BUSCAR_DEUDA = "apps/web/ui/plantillas/cuenta-corriente/BuscadorDeDeudores.cliente.tsx";
const PROPOSITO_DE_COBRAR_DEUDA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/cuenta-corriente/PR-CC-1-ficha-del-cliente-y-clases-a-cobrar.md (cobrar lo que el cliente debe); la pantalla la decidió el dueño el 25/12/2026: arquitectura/decisiones/registro/DEC-CCL-030.json",
});
const COBRAR_LA_ESTADIA = "apps/web/ui/plantillas/reservas/HojaDelCobroDeLaEstadia.cliente.tsx";
const DEVOLVER_LA_SENA = "apps/web/ui/plantillas/reservas/DevolverLaSena.cliente.tsx";
const VENDER = "apps/web/ui/plantillas/cobrar/HojaDeVenderACuenta.cliente.tsx";
const SALDO_A_FAVOR = "apps/web/ui/plantillas/cuenta-corriente/PantallaDeSaldoAFavor.cliente.tsx";
const DESHACER_SENA = "apps/web/ui/plantillas/cuenta-corriente/HojaDeDeshacerLaSena.cliente.tsx";
const ANULAR_COBRANZA =
  "apps/web/ui/plantillas/cuenta-corriente/FormularioDeAnularCobranzaACuenta.cliente.tsx";
const COMPENSAR = "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCompensar.cliente.tsx";
/** T1b-2b: aplicar el saldo a favor y anular una cobranza a cuenta (maqueta T1b-2, B y C; inventario aceptado por el orquestador, DEC-CCL-016; CC-012 y CC-013 del dueño). */
const PROPOSITO_DEL_SALDO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/reservas/00-cadena-del-dinero-v3.md (T1b) y la maqueta T1b-2 («Aplicar saldo a favor» y «Anular cobranza a cuenta»); arquitectura/decisiones/registro/DEC-CCL-012.json, DEC-CCL-013.json y DEC-CCL-016.json",
});
/** D: «Compensar cuentas» (compensación entre las dos cuentas de una parte; el dueño la confirmó el 19/12/2026, `DEC-CCL-023`). */
const PROPOSITO_DE_COMPENSAR = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/reservas/00-cadena-del-dinero-v3.md (cuenta corriente de la parte) y arquitectura/decisiones/registro/DEC-CCL-023.json (compensar las dos cuentas de una parte; se anula entera)",
});
const SALDO_INICIAL = "apps/web/ui/plantillas/cuenta-corriente/PantallaDeSaldoInicial.cliente.tsx";
const PROPOSITO_DEL_SALDO_INICIAL = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/autorizaciones-del-dueno.md (A-115, punto 3) y arquitectura/decisiones/registro/DEC-CCL-054.json; quién: gerente o administrador (cuenta_corriente.cargar_saldo_inicial)",
});
const REQUIERE_CUENTA_CORRIENTE = {
  modulo: "cuenta_corriente",
  estadoDeEmpresa: ["ACTIVE"],
} as const;
const PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/cuenta-corriente/PR-CC-1-ficha-del-cliente-y-clases-a-cobrar.md §2 y §3 (habilitar, condiciones, suspender y reactivar) y la maqueta cuenta-corriente-ficha-listado-y-cobro.html (v2, aprobada por el dueño el 26/11/2026); arquitectura/decisiones/registro/DEC-CCL-006.json",
});

const PROPOSITO_DE_COBRAR = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/cuenta-corriente/PR-CC-1-ficha-del-cliente-y-clases-a-cobrar.md y la maqueta cuenta-corriente-ficha-listado-y-cobro.html (hoja «Cobrar un ticket a cuenta», aprobada por el dueño el 26/11/2026)",
});

export const DATOS_DE_CUENTA_CORRIENTE = {
  "cliente-a-habilitar-de-cuenta-corriente": {
    ficha: "src/modulos/cuenta_corriente/casos-de-uso/habilitar.ts",
    propositos: [
      PROPOSITO(
        "Cliente activo sin cuenta corriente al que se le habilita crédito (pantalla «Habilitar cuenta corriente»); el servidor revalida que sea cliente activo, con CUIT y razón social, y sin ficha.",
      ),
    ],
    consumidores: [HABILITAR],
    ponerPor: ["cuenta_corriente.administrar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "plazo-de-cuenta-corriente": {
    ficha: "src/modulos/cuenta_corriente/dominio/condiciones.ts",
    propositos: [
      PROPOSITO(
        "Plazo de pago en días de la cuenta corriente de un cliente, entero de 1 a 365; al habilitar y al cambiar las condiciones.",
      ),
    ],
    consumidores: [HABILITAR, CONDICIONES],
    ponerPor: ["cuenta_corriente.administrar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "limite-de-cuenta-corriente": {
    ficha: "src/primitivas/dinero/forma-del-importe.ts",
    propositos: [
      PROPOSITO(
        "Límite de crédito en pesos de la cuenta corriente de un cliente, cero o más; al habilitar y al cambiar las condiciones. Solo se guarda: lo hace cumplir el cargo de una venta a cuenta.",
      ),
    ],
    consumidores: [HABILITAR, CONDICIONES],
    ponerPor: ["cuenta_corriente.administrar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "motivo-de-suspension-de-cuenta-corriente": {
    ficha: "src/primitivas/texto/motivo-de-suspension-de-cuenta.ts",
    propositos: [
      PROPOSITO(
        "Motivo, obligatorio, por el que se suspende la cuenta corriente de un cliente; se guarda en la ficha y se ve en el aviso de la ficha suspendida.",
      ),
    ],
    consumidores: [SUSPENDER],
    ponerPor: ["cuenta_corriente.administrar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "motivo-de-reactivacion-de-cuenta-corriente": {
    ficha: "src/primitivas/texto/motivo-de-suspension-de-cuenta.ts",
    propositos: [
      PROPOSITO(
        "Motivo, obligatorio, por el que se reactiva la cuenta corriente de un cliente suspendido; queda en la constancia de auditoría (misma regla de texto que el motivo de suspender).",
      ),
    ],
    consumidores: [REACTIVAR],
    ponerPor: ["cuenta_corriente.administrar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "ticket-a-cobrar-a-cuenta": {
    // Sin primitiva: es la elección de uno de los tickets pendientes del cliente (lista cerrada que arma el servidor); el servidor revalida que sea de ese cliente, de la empresa y de una sucursal de quien cobra.
    ficha: "src/composicion/cobro-a-cuenta.ts",
    propositos: [
      {
        para: "Ticket pendiente del cliente que se va a cobrar, elegido por quien cobra (se propone el más viejo que se pueda cobrar ahí), en la pantalla «Cobrar un ticket a cuenta».",
        fuente:
          "Pedernal-docs/11-especificaciones/briefs/cuenta-corriente/PR-CC-1-ficha-del-cliente-y-clases-a-cobrar.md (hoja «Cobrar un ticket a cuenta»); el selector lo decidió el dueño el 25/12/2026: arquitectura/decisiones/registro/DEC-VEN-143.json",
      },
    ],
    consumidores: [COBRAR_A_CUENTA],
    ponerPor: ["tickets.cobrar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "cliente-con-deuda-buscado": {
    ficha: "src/modulos/cuenta_corriente/casos-de-uso/buscar-deudores.ts",
    propositos: [
      PROPOSITO_DE_COBRAR_DEUDA(
        "Parte del nombre o del documento del cliente que debe, para encontrarlo en «Cobrar deuda»; no se guarda. El servidor exige tres letras o números y devuelve pocos resultados, solo con el nombre.",
      ),
    ],
    consumidores: [BUSCAR_DEUDA],
    ponerPor: ["cuenta_corriente.cobrar_a_cuenta"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "deuda-que-se-paga": {
    // Sin primitiva: es marcar cuáles de las deudas listadas se saldan primero (lista cerrada que arma el servidor); el servidor revalida que sigan abiertas, sean del cliente y se vean.
    ficha: "src/modulos/cuenta_corriente/dominio/cobranza-a-cuenta.ts",
    propositos: [
      PROPOSITO_DE_COBRAR_DEUDA(
        "Qué deudas está pagando el cliente, en la hoja de «Cobrar deuda».",
      ),
    ],
    consumidores: [COBRAR_DEUDA],
    ponerPor: ["cuenta_corriente.cobrar_a_cuenta"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "caja-de-cobro-a-cuenta": {
    // Sin primitiva: es la elección de una de las cajas con sesión abierta hoy de la sucursal del ticket (lista cerrada que arma el servidor); el servidor revalida caja, sesión y jornada.
    ficha: "src/modulos/caja/cobrar/opciones-de-cobro.ts",
    propositos: [
      PROPOSITO_DE_COBRAR(
        "Caja abierta de la sucursal del ticket donde entra el cobro de un ticket a cuenta (pantalla «Cobrar un ticket a cuenta»), de entre las que tienen la sesión abierta hoy.",
      ),
      {
        para: "Caja abierta de la sucursal de trabajo donde entra la seña de una estadía (pantalla «Registrar cobro»), de entre las que tienen la sesión abierta hoy.",
        fuente:
          "Pedernal-docs/11-especificaciones/briefs/reservas/00-cadena-del-dinero-v3.md (todo cobro entra en el turno abierto de quien lo carga); arquitectura/decisiones/registro/DEC-RES-129.json",
      },
      {
        para: "Caja abierta de la sucursal elegida donde entra una cobranza a cuenta sin ticket (pantalla «Cobrar a cuenta»), de entre las que tienen la sesión abierta hoy.",
        fuente:
          "Pedernal-docs/11-especificaciones/briefs/reservas/00-cadena-del-dinero-v3.md (revisión 3: todo cobro entra en el turno abierto de quien lo carga) y la maqueta T1b-2 «Cobrar a cuenta»; arquitectura/decisiones/registro/DEC-CCL-011.json",
      },
      {
        para: "Caja abierta de la sucursal de trabajo de donde sale la devolución de una seña (pantalla «Cuenta de la estadía»), cuando hay más de una abierta.",
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md (dueño, 28/12/2026, acta A-85: se devuelve con lo que ya existe en Caja); arquitectura/decisiones/registro/DEC-RES-121.json",
      },
    ],
    consumidores: [
      COBRAR_A_CUENTA,
      COBRANZA_A_CUENTA,
      COBRAR_DEUDA,
      COBRAR_LA_ESTADIA,
      DEVOLVER_LA_SENA,
    ],
    ponerPor: [
      "tickets.cobrar",
      "cuenta_corriente.cobrar_a_cuenta",
      "reservas.registrar_cobro",
      "devoluciones.registrar",
    ],
    requiere: { modulo: "caja", estadoDeEmpresa: ["ACTIVE"] },
  },
  "saldo-a-favor-a-aplicar": {
    // Sin primitiva: es la elección de uno de los saldos a favor abiertos del cliente (lista cerrada que arma el servidor); el servidor revalida que sea de ese cliente y de la empresa, y que alcance.
    ficha: "src/modulos/cuenta_corriente/casos-de-uso/saldo-a-favor.ts",
    propositos: [
      {
        para: "Saldo a favor del cliente que se usa al aplicarlo a una deuda, elegido a mano por quien cobra (la empresa decide: nunca se elige solo), en la pantalla «Aplicar saldo a favor».",
        fuente:
          "Pedernal-docs/11-especificaciones/briefs/reservas/00-cadena-del-dinero-v3.md (T1b); arquitectura/decisiones/registro/DEC-CCL-017.json (dueño, 15/12/2026)",
      },
    ],
    consumidores: [SALDO_A_FAVOR],
    ponerPor: ["cuenta_corriente.aplicar_saldo_a_favor"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "cargo-a-aplicar-de-saldo-a-favor": {
    // Sin primitiva: es la elección de una de las deudas abiertas del cliente (lista cerrada que arma el servidor); el servidor revalida que sea un cargo del mismo cliente con algo pendiente.
    ficha: "src/modulos/cuenta_corriente/casos-de-uso/saldo-a-favor.ts",
    propositos: [
      PROPOSITO_DEL_SALDO(
        "Deuda abierta del cliente (un cargo del libro) a la que se aplica su saldo a favor, en la pantalla «Aplicar saldo a favor».",
      ),
    ],
    consumidores: [SALDO_A_FAVOR],
    ponerPor: ["cuenta_corriente.aplicar_saldo_a_favor"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "importe-a-aplicar-de-saldo-a-favor": {
    ficha: "src/primitivas/dinero/forma-del-importe.ts",
    propositos: [
      PROPOSITO_DEL_SALDO(
        "Importe en pesos del saldo a favor que se aplica a la deuda elegida; el tope (ni más que el saldo a favor ni más que lo pendiente de la deuda) lo impone el libro en la base.",
      ),
    ],
    consumidores: [SALDO_A_FAVOR],
    ponerPor: ["cuenta_corriente.aplicar_saldo_a_favor"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "motivo-de-sena-deshecha": {
    ficha: "src/primitivas/texto/motivo-de-sena-deshecha.ts",
    propositos: [
      PROPOSITO_DEL_SALDO(
        "Motivo, obligatorio, por el que se deshace lo que una seña cubrió de una factura; queda en la auditoría.",
      ),
    ],
    consumidores: [DESHACER_SENA],
    ponerPor: ["cuenta_corriente.deshacer_sena_aplicada"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "motivo-de-anulacion-de-cobranza-a-cuenta": {
    ficha: "src/modulos/caja/dominio/texto.ts",
    propositos: [
      PROPOSITO_DEL_SALDO(
        "Motivo, obligatorio, con el que se anula una cobranza a cuenta: la plata sale de la caja por los mismos medios y las deudas vuelven a quedar abiertas; queda en el movimiento y en la auditoría.",
      ),
    ],
    consumidores: [ANULAR_COBRANZA],
    ponerPor: ["cuenta_corriente.anular_cobranza_a_cuenta"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "importe-a-compensar-de-factura": {
    ficha: "src/primitivas/dinero/forma-del-importe.ts",
    propositos: [
      PROPOSITO_DE_COMPENSAR(
        "Importe en pesos que se compensa de una factura o un ticket; no puede pasar de lo pendiente de ese renglón y los dos lados tienen que sumar lo mismo (lo impone el servidor y, en la base, el libro).",
      ),
    ],
    consumidores: [COMPENSAR],
    ponerPor: ["cuenta_corriente.compensar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "referencia-de-la-compensacion": {
    ficha: "src/modulos/saldos_de_partes/dominio/asiento.ts",
    propositos: [
      PROPOSITO_DE_COMPENSAR(
        "Referencia opcional de la compensación (un acuerdo, una nota); queda en el detalle de los dos asientos y en la auditoría.",
      ),
    ],
    consumidores: [COMPENSAR],
    ponerPor: ["cuenta_corriente.compensar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "motivo-de-anulacion-de-compensacion": {
    ficha: "src/modulos/saldos_de_partes/dominio/asiento.ts",
    propositos: [
      PROPOSITO_DE_COMPENSAR(
        "Motivo, obligatorio, con el que se anula una compensación entera: los dos lados vuelven a quedar abiertos; queda en el detalle de los espejos y en la auditoría.",
      ),
    ],
    consumidores: [COMPENSAR],
    ponerPor: ["cuenta_corriente.compensar"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "cliente-a-cuenta-de-la-venta": {
    ficha: "src/modulos/cuenta_corriente/casos-de-uso/ver-cliente-para-vender.ts",
    propositos: [
      {
        para: "Cliente con cuenta corriente al que se le carga la venta al cobrar (hoja «Vender a cuenta corriente»); el servidor revalida que sea de la empresa, tenga la cuenta habilitada y que la venta no pase el límite.",
        fuente:
          "Pedernal-docs/11-especificaciones/briefs/cuenta-corriente/PR-CC-2-cargo-a-cuenta-al-cerrar-el-ticket.md (elegir el cliente al cobrar) y la maqueta cuenta-corriente-elegir-cliente.html (aprobada por el dueño el 26/11/2026); arquitectura/decisiones/registro/DEC-CCL-008.json",
      },
    ],
    consumidores: [VENDER],
    ponerPor: ["cuenta_corriente.cargar_a_cuenta"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "importe-del-saldo-inicial": {
    ficha: "src/primitivas/dinero/forma-del-importe.ts",
    propositos: [
      PROPOSITO_DEL_SALDO_INICIAL(
        "Lo que el cliente ya debía cuando la empresa empezó a usar el sistema: más que cero; queda un solo saldo inicial vigente por cliente.",
      ),
    ],
    consumidores: [SALDO_INICIAL],
    ponerPor: ["cuenta_corriente.cargar_saldo_inicial"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
  "motivo-de-anulacion-del-saldo-inicial": {
    ficha: "src/modulos/caja/dominio/texto.ts",
    propositos: [
      PROPOSITO_DEL_SALDO_INICIAL(
        "Motivo, obligatorio, con el que se anula un saldo inicial mal cargado: queda junto al registro y en la auditoría.",
      ),
    ],
    consumidores: [SALDO_INICIAL],
    ponerPor: ["cuenta_corriente.cargar_saldo_inicial"],
    requiere: REQUIERE_CUENTA_CORRIENTE,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
