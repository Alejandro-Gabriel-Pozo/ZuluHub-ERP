import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeATexto,
  importeCero,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico, type PersonaId } from "../../../primitivas/identificadores/marca";
import { exigirClave } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  imputarEnTx,
  registrarAsientoEnTx,
  type AsientoGuardado,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  CLASE_DE_LA_COBRANZA_A_CUENTA,
  CLASE_DE_LA_SENA,
  CLASE_DEL_CREDITO_A_FAVOR,
  ORDEN_DE_LA_COBRANZA,
  ORDEN_DE_LA_SENA,
  ORDEN_DEL_EXCEDENTE,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  claveDeLaImputacionDeLaCobranzaACuenta,
  claveDelAsientoDeLaCobranza,
  claveDelIngresoDeLaCobranza,
  distribucionDeLaCobranza,
  esDelMismoDestino,
  MAXIMO_DE_DEUDAS_MARCADAS,
  negativo,
  type DestinoDelCobro,
} from "../dominio/cobranza-a-cuenta";
import type { AlcanceDeLaDeuda } from "./cargos-para-el-reparto";
import { repartoDeLaDeuda } from "./reparto-de-la-deuda";
import type { TxDeCuentaCorriente } from "./contrato";
import type {
  CajaParaCuentaCorriente,
  CobroDeLaCobranza,
  CodigoDeCajaParaCuentaCorriente,
} from "./puertos-de-caja";

/** La transacción de la cobranza a cuenta: la de la cuenta corriente más el libro entero (escribe asientos e imputaciones). La arma la composición con la conexión de la app. */
export type TxDeCobranzaACuenta = TxDeCuentaCorriente & TxDeSaldos;

/** Lo que la pieza necesita de afuera: las reglas de la empresa (permisos) y el puerto de Caja. */
export type DependenciasDeCobrarAlCliente<Tx extends TxDeCobranzaACuenta> = Readonly<{
  reglas: ReglasDeEmpresa;
  caja: CajaParaCuentaCorriente<Tx>;
}>;

export type EntradaDeCobrarACuenta = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, corte de red) no cobra dos veces. */
  claveDeIdempotencia: string;
  /** El cliente (una parte identificada con rol de cliente). */
  clienteId: string;
  /** La caja abierta donde entra la plata; la sucursal sale de la caja. */
  cajaId: string;
  /** De 1 a 50 cobros, uno por medio (las reglas de Caja). */
  cobros: readonly CobroDeLaCobranza[];
  /** Las deudas (asientos de cargo) que se saldan primero, en ese orden; el resto, lo más antiguo primero. Sin importes. */
  primero?: readonly string[];
  /** El reparto que se le mostró a quien cobra antes de confirmar: si al cobrar sería otro, no se cobra (`DEUDA_CAMBIO`). No decide nada: solo se compara. */
  esperado?: readonly Readonly<{ cargoId: string; importe: ImporteJson }>[];
}>;

export type SalidaDeCobrarACuenta = Readonly<{
  /** El ingreso de dinero de Caja: el origen de los asientos y lo que identifica a la cobranza para anularla. */
  ingresoId: string;
  total: ImporteJson;
  /** Cuánto se imputó a la deuda y a qué cargos, lo más antiguo primero. */
  imputado: ImporteJson;
  imputaciones: readonly Readonly<{ cargoId: string; importe: ImporteJson }>[];
  /** Lo que quedó a favor del cliente (cero si no sobró). */
  aFavor: ImporteJson;
  yaExistia: boolean;
}>;

type ErrorPropio =
  | CodigoDeCajaParaCuentaCorriente
  | ErrorDelLibro
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "CLIENTE_NO_ENCONTRADO"
  /** CC-015 del dueño: sin cliente identificado (un atajo, uno inactivo o anonimizado, o sin rol de cliente) no hay saldo a favor. */
  | "CLIENTE_NO_IDENTIFICADO"
  /** Espejo de DEC-COM-040: el cliente debe algo en una sucursal que quien cobra no ve: «lo más antiguo» no se puede decidir. */
  | "DEUDA_FUERA_DE_ALCANCE"
  /** Una deuda marcada ya no está abierta, no es del cliente o no la ve quien cobra. */
  | "DEUDA_CAMBIO"
  /** Solo cobrando lo visible (DEC-CCL-030): no se cobra más que lo que se ve. */
  | "IMPORTE_SUPERA_LO_ADEUDADO";

export type ErrorAlCobrarAlClienteEnTx = ErrorPropio | MotivoDeRechazo | ErrorDeAlcance;

/**
 * Cobrar al cliente dentro de la transacción de quien llama: LA ÚNICA pieza que junta el ingreso de dinero en Caja con el crédito en la cuenta del cliente. La usa la cobranza a cuenta y la van a
 * usar las reservas. Previene una segunda copia de «permiso de Caja + caja + libro», donde un olvido duplica plata. Chequeo: `test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts`.
 *
 * HACE, en este orden: exige `ingresos_de_dinero.registrar`; valida la clave y el cliente identificado; registra el ingreso por el puerto de Caja con la clave derivada del pedido (si ya existía,
 * devuelve lo hecho) y, según `destino`:
 *  · `A_DEUDA`: reparte primero lo marcado en `primero` y después lo más antiguo, escribe los asientos, los imputa y deja la constancia `COBRANZA_A_CUENTA_REGISTRADA`;
 *  · `SENA`: un solo asiento SENA por el total, sin imputar (la deuda no se toca), con la constancia `SENA_REGISTRADA`; en la salida `imputado` y `aFavor` van en cero.
 * Todo o nada. `destino` y `alcanceDeLaDeuda` van aparte de la entrada a propósito: los fija el código que llama, nunca un pedido que venga de la pantalla. Con `SOLO_LO_VISIBLE` se cobra solo la
 * deuda de las sucursales de quien cobra y nunca más que su total (no deja saldo a favor).
 * La seña retenida NO cuenta en el saldo de la cuenta (DEC-CCL-025): no baja la deuda ni sube lo disponible; cuenta recién lo que se aplique (`saldos_de_partes/persistencia/sena-retenida.ts`).
 * Una seña no se anula por `anularCobranzaACuenta` (responde `COBRANZA_NO_ENCONTRADA`) ni por la puerta de Caja; quién la anula o la devuelve es de la reserva.
 *
 * LO QUE DEBE HACER QUIEN LLAMA (la pieza NO lo hace):
 *  · autorizar su propia acción y comprobar que la empresa opera, y pasar la persona del contexto;
 *  · decidir si exige el módulo `cuenta_corriente` habilitado en la empresa;
 *  · abrir una transacción SERIALIZABLE y deshacerla entera ante cualquier error;
 *  · volver a correr UNA vez ante un choque en `UNICAS_DE_LA_COBRANZA` (dos pedidos con la misma clave a la vez) y traducir los errores del libro.
 */
export async function cobrarAlClienteEnTx<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobrarAlCliente<Tx>,
  tx: Tx,
  contexto: ContextoOperativo,
  persona: PersonaId,
  destino: DestinoDelCobro,
  entrada: EntradaDeCobrarACuenta,
  alcanceDeLaDeuda: AlcanceDeLaDeuda = "TODA_O_NADA",
): Promise<Resultado<SalidaDeCobrarACuenta, ErrorAlCobrarAlClienteEnTx>> {
  const deCaja = await exigirAccion(d.reglas, "ingresos_de_dinero.registrar", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!deCaja.ok) return deCaja;
  const clave = exigirClave(entrada.claveDeIdempotencia);
  if (!clave.ok) return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
  const primero = entrada.primero ?? [];
  // Lista blanca: identificadores bien formados, sin repetir, hasta el tope; una seña no marca deudas.
  if (
    primero.length > MAXIMO_DE_DEUDAS_MARCADAS ||
    !primero.every(esUuidCanonico) ||
    new Set(primero).size !== primero.length ||
    (destino === "SENA" && primero.length > 0)
  ) {
    return err("DEUDA_CAMBIO");
  }
  const cliente = await clienteIdentificado(tx, contexto, entrada.clienteId);
  if (!cliente.ok) return cliente;

  const ingreso = await d.caja.registrarIngresoEnTx(tx, contexto, persona, {
    clave: claveDelIngresoDeLaCobranza(clave.valor),
    cajaId: entrada.cajaId,
    terceroNombre: cliente.valor.nombre,
    cobros: entrada.cobros,
  });
  if (!ingreso.ok) return ingreso;
  const { ingresoId, total } = ingreso.valor;
  if (ingreso.valor.yaExistia) {
    return lohecho(tx, contexto, destino, ingresoId, total, entrada.clienteId, primero);
  }

  if (destino === "SENA") {
    const sena = await registrarAsientoEnTx(tx, contexto, {
      parteId: entrada.clienteId,
      sentido: "A_COBRAR",
      clase: CLASE_DE_LA_SENA,
      importe: negativo(total),
      origen: { tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA, id: ingresoId, orden: ORDEN_DE_LA_SENA },
      clave: claveDelAsientoDeLaCobranza(ingresoId, ORDEN_DE_LA_SENA),
      hechoEn: contexto.ahora,
      distribucion: [{ centroDeCosto: ingreso.valor.sucursalId, importe: negativo(total) }],
    });
    if (!sena.ok) return sena;
    await tx.auditoria.registrar({
      empresaId: contexto.empresaId,
      actorPersonaId: persona,
      entidad: "sena",
      entidadId: ingresoId,
      accion: "SENA_REGISTRADA",
      despues: { clienteId: entrada.clienteId, total: importeATexto(total) },
    });
    return ok(salidaDeLaSena(ingresoId, total, false));
  }

  // Los cargos abiertos, leídos AHORA (serializable) y dentro del alcance de quien cobra.
  const reparto = await repartoDeLaDeuda(
    tx,
    contexto,
    entrada.clienteId,
    total,
    primero,
    alcanceDeLaDeuda,
  );
  if (!reparto.ok) return reparto;
  const { imputaciones, imputado, excedente, distribuciones } = reparto.valor;
  if (entrada.esperado !== undefined && !esLoQueSeMostro(imputaciones, entrada.esperado)) {
    return err("DEUDA_CAMBIO");
  }
  if (imputado.unidades > 0n) {
    const distribucion = distribucionDeLaCobranza(imputaciones, distribuciones, imputado);
    if (!distribucion.ok) return distribucion;
    const cobranza = await registrarAsientoEnTx(tx, contexto, {
      parteId: entrada.clienteId,
      sentido: "A_COBRAR",
      clase: CLASE_DE_LA_COBRANZA_A_CUENTA,
      importe: negativo(imputado),
      origen: {
        tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA,
        id: ingresoId,
        orden: ORDEN_DE_LA_COBRANZA,
      },
      clave: claveDelAsientoDeLaCobranza(ingresoId, ORDEN_DE_LA_COBRANZA),
      hechoEn: contexto.ahora,
      distribucion: distribucion.valor,
    });
    if (!cobranza.ok) return cobranza;
    const imputada = await imputarEnTx(tx, contexto, {
      saldanteId: cobranza.valor.asientoId,
      repartos: imputaciones.map((i) => ({ saldadoId: i.cargoId, importe: i.importe })),
      clave: claveDeLaImputacionDeLaCobranzaACuenta(ingresoId, primero),
    });
    if (!imputada.ok) return imputada;
  }
  if (excedente.unidades > 0n) {
    const credito = await registrarAsientoEnTx(tx, contexto, {
      parteId: entrada.clienteId,
      sentido: "A_COBRAR",
      clase: CLASE_DEL_CREDITO_A_FAVOR,
      importe: negativo(excedente),
      origen: {
        tipo: ORIGEN_DE_LA_COBRANZA_A_CUENTA,
        id: ingresoId,
        orden: ORDEN_DEL_EXCEDENTE,
      },
      clave: claveDelAsientoDeLaCobranza(ingresoId, ORDEN_DEL_EXCEDENTE),
      hechoEn: contexto.ahora,
      distribucion: [{ centroDeCosto: ingreso.valor.sucursalId, importe: negativo(excedente) }],
    });
    if (!credito.ok) return credito;
  }
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    entidad: "cobranza_a_cuenta",
    entidadId: ingresoId,
    accion: "COBRANZA_A_CUENTA_REGISTRADA",
    despues: {
      clienteId: entrada.clienteId,
      total: importeATexto(total),
      imputado: importeATexto(imputado),
      aFavor: importeATexto(excedente),
      cargos: imputaciones.length,
    },
  });
  return ok({
    ingresoId,
    total: importeAJson(total),
    imputado: importeAJson(imputado),
    imputaciones: imputaciones.map((i) => ({
      cargoId: i.cargoId,
      importe: importeAJson(i.importe),
    })),
    aFavor: importeAJson(excedente),
    yaExistia: false,
  });
}

/**
 * Dos pedidos con la misma clave a la vez (el doble clic) chocan en una restricción única del ingreso, de un movimiento o de un asiento en vez de verse como conflicto de serialización: se vuelve
 * a correr el caso UNA vez y ahora ve lo hecho (`yaExistia`).
 */
export const UNICAS_DE_LA_COBRANZA = [
  "movimiento_de_dinero_clave_uk",
  "movimiento_caja_clave_uk",
  "asiento_de_saldo_clave_uk",
  "asiento_de_saldo_origen_uk",
  "asiento_de_saldo_anula_uk",
  "imputacion_de_saldo_clave_uk",
] as const;

/**
 * El cliente de la cobranza (CC-015 del dueño): existe en la empresa (si no, `CLIENTE_NO_ENCONTRADO`: otra empresa es inexistente), está activo, no es un atajo y tiene el rol de cliente activo
 * (si no, `CLIENTE_NO_IDENTIFICADO`). Devuelve el nombre con que Caja anota quién pagó.
 */
async function clienteIdentificado(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  clienteId: string,
): Promise<
  Resultado<Readonly<{ nombre: string }>, "CLIENTE_NO_ENCONTRADO" | "CLIENTE_NO_IDENTIFICADO">
> {
  if (!esUuidCanonico(clienteId)) return err("CLIENTE_NO_ENCONTRADO");
  const parte = await tx.partes.obtener(contexto.empresaId, clienteId);
  if (parte === null) return err("CLIENTE_NO_ENCONTRADO");
  if (parte.estado !== "ACTIVA" || parte.esAtajo || parte.nombre === null) {
    return err("CLIENTE_NO_IDENTIFICADO");
  }
  const roles = await tx.partes.rolesDe(contexto.empresaId, [clienteId]);
  if (!roles.some((r) => r.rol === "CUSTOMER" && r.activo)) return err("CLIENTE_NO_IDENTIFICADO");
  const nombre = parte.apellido === null ? parte.nombre : `${parte.nombre} ${parte.apellido}`;
  return ok({ nombre });
}

/** ¿El reparto que se va a escribir es el que se mostró? Mismos cargos y mismos centavos, sin importar el orden. */
function esLoQueSeMostro(
  imputaciones: readonly Readonly<{ cargoId: string; importe: Importe }>[],
  esperado: NonNullable<EntradaDeCobrarACuenta["esperado"]>,
): boolean {
  const mostrado = new Map(
    esperado.map((e) => [e.cargoId, `${e.importe.moneda} ${e.importe.monto}`]),
  );
  return (
    mostrado.size === esperado.length &&
    mostrado.size === imputaciones.length &&
    imputaciones.every((i) => {
      const enJson = importeAJson(i.importe);
      return mostrado.get(i.cargoId) === `${enJson.moneda} ${enJson.monto}`;
    })
  );
}

/** La seña no salda deuda ni queda como saldo a favor: todo el total es la seña. */
function salidaDeLaSena(
  ingresoId: string,
  total: Importe,
  yaExistia: boolean,
): SalidaDeCobrarACuenta {
  const cero = importeAJson(importeCero(ARS));
  return {
    ingresoId,
    total: importeAJson(total),
    imputado: cero,
    imputaciones: [],
    aFavor: cero,
    yaExistia,
  };
}

/** La repetición: los asientos del ingreso dicen qué se hizo. Si son de otro cliente, la clave se usó para otro pedido. */
async function lohecho(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  destino: DestinoDelCobro,
  ingresoId: string,
  total: Importe,
  clienteId: string,
  primero: readonly string[],
): Promise<Resultado<SalidaDeCobrarACuenta, "CLAVE_REUTILIZADA">> {
  const asientos = await asientosDeLaCobranza(tx, contexto, ingresoId);
  const sena = await tx.asientos.porOrigen(
    contexto.empresaId,
    ORIGEN_DE_LA_COBRANZA_A_CUENTA,
    ingresoId,
    ORDEN_DE_LA_SENA,
  );
  const hechos = [asientos.cobranza, asientos.credito, sena].filter((a) => a !== null);
  if (hechos.length === 0) {
    throw new Error("invariante rota: un ingreso de cobranza sin sus asientos");
  }
  const mismoDestino = esDelMismoDestino(destino, {
    deuda: asientos.cobranza !== null || asientos.credito !== null,
    sena: sena !== null,
  });
  if (!mismoDestino || hechos.some((a) => a.parteId !== clienteId)) return err("CLAVE_REUTILIZADA");
  // Las marcadas del pedido original están en la clave de su imputación: con otras, o sin deuda que imputar, es otro pedido.
  const marcadasIguales =
    asientos.cobranza === null
      ? primero.length === 0
      : (
          await tx.imputaciones.porClave(
            contexto.empresaId,
            claveDeLaImputacionDeLaCobranzaACuenta(ingresoId, primero),
          )
        ).length > 0;
  if (!marcadasIguales) return err("CLAVE_REUTILIZADA");
  if (sena !== null) return ok(salidaDeLaSena(ingresoId, total, true));
  const cero = importeCero(ARS);
  const positivo = (a: AsientoGuardado | null): Importe =>
    a === null ? cero : { ...a.importe, unidades: -a.importe.unidades };
  const imputaciones =
    asientos.cobranza === null
      ? []
      : (await tx.imputaciones.paresVigentesDe(contexto.empresaId, asientos.cobranza.id)).filter(
          (p) => p.saldanteId === asientos.cobranza?.id,
        );
  return ok({
    ingresoId,
    total: importeAJson(total),
    imputado: importeAJson(positivo(asientos.cobranza)),
    imputaciones: imputaciones.map((i) => ({
      cargoId: i.saldadoId,
      importe: importeAJson(i.importe),
    })),
    aFavor: importeAJson(positivo(asientos.credito)),
    yaExistia: true,
  });
}

/** Los dos asientos ORIGINALES de una cobranza a cuenta (orden 1 y 2), si existen. */
export async function asientosDeLaCobranza(
  tx: TxDeCobranzaACuenta,
  contexto: ContextoOperativo,
  ingresoId: string,
): Promise<Readonly<{ cobranza: AsientoGuardado | null; credito: AsientoGuardado | null }>> {
  return {
    cobranza: await tx.asientos.porOrigen(
      contexto.empresaId,
      ORIGEN_DE_LA_COBRANZA_A_CUENTA,
      ingresoId,
      ORDEN_DE_LA_COBRANZA,
    ),
    credito: await tx.asientos.porOrigen(
      contexto.empresaId,
      ORIGEN_DE_LA_COBRANZA_A_CUENTA,
      ingresoId,
      ORDEN_DEL_EXCEDENTE,
    ),
  };
}
