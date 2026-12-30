import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import {
  ERRORES_DEL_LIBRO,
  anularAsientoEnTx,
  detalleDesdeTexto,
  registrarAsientoEnTx,
  traducirErroresDelLibro,
  type ErrorDelLibro,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  CLASE_DEL_SALDO_INICIAL,
  DETALLE_DE_LA_ANULACION_DEL_SALDO_INICIAL,
  ORIGEN_DEL_SALDO_INICIAL,
  claveDeLaAnulacionDelSaldoInicial,
  claveDelCargoDelSaldoInicial,
} from "../dominio/saldo-inicial";
import type { RepositorioDeSaldosIniciales } from "../persistencia/repositorio-de-saldos-iniciales";
import type { TxDeCuentaCorriente } from "./contrato";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import {
  DECLARACIONES_DE_CONSULTAS_DE_SALDO_INICIAL,
  DECLARACIONES_DE_SALDO_INICIAL,
} from "./declaraciones-de-saldo-inicial";

export type TxDeSaldoInicial = TxDeCuentaCorriente &
  TxDeSaldos &
  Readonly<{ saldosIniciales: RepositorioDeSaldosIniciales }>;

export type DependenciasDeSaldoInicial<Tx extends TxDeSaldoInicial> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
}>;

export type EntradaDeCargarSaldoInicial = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetirla no carga dos veces. */
  claveDeIdempotencia: string;
  clienteId: string;
  /** La sucursal de trabajo que resolvió el servidor (nunca el navegador): el centro de costo de la deuda. */
  sucursalId: string;
  importe: Importe;
}>;

export type EntradaDeAnularSaldoInicial = Readonly<{
  claveDeIdempotencia: string;
  clienteId: string;
  /** El saldo inicial que la persona VIO: si el vigente es otro (alguien lo anuló y cargó de nuevo), no se anula. */
  saldoInicialId: string;
  motivo: string;
}>;

export type SalidaDeSaldoInicial = Readonly<{ yaExistia: boolean }>;

type ErrorPropio =
  | ErrorDelLibro
  | ErrorDeAlcance
  | "DATOS_INVALIDOS"
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "CLAVE_REUTILIZADA"
  | "CLIENTE_SIN_CUENTA_HABILITADA"
  | "SALDO_INICIAL_YA_CARGADO"
  | "SALDO_INICIAL_NO_ENCONTRADO"
  | "SALDO_INICIAL_CON_COBROS"
  | "SALDO_INICIAL_CAMBIO"
  | "MOTIVO_INVALIDO"
  | "VENCIMIENTO_INVALIDO";

export type ErrorDeSaldoInicial =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/** Lo que dice que otro pedido ya ganó: se vuelve a correr una vez y se ve lo hecho. */
const UNICAS = [
  "saldo_inicial_clave_uk",
  "saldo_inicial_un_vigente_uk",
  "asiento_de_saldo_clave_uk",
  "asiento_de_saldo_origen_uk",
  "asiento_de_saldo_anula_uk",
] as const;

export type HojaDelSaldoInicial = Readonly<{
  nombre: string | null;
  conCuenta: boolean;
  vigente: Readonly<{ id: string; importe: Importe; cargadoEn: Date; conCobros: boolean }> | null;
}>;

type R = Resultado<SalidaDeSaldoInicial, ErrorPropio | MotivoDeRechazo | EmpresaNoOpera>;

/**
 * Cargar y anular el saldo inicial de un cliente (0277; dueño 29/12/2026, A-115: «lo que ya deben los clientes se carga como saldo inicial»). En una transacción: la ficha del cliente se toma `FOR UPDATE` (dos cargas
 * al mismo cliente se turnan), la clave decide la repetición y la base admite UNO vigente por cliente. El cargo vence a la fecha de hoy (Argentina) más el plazo de la ficha. Anular es el espejo en el libro más quién,
 * cuándo y por qué: nada se borra, y con cobros aplicados no se anula (primero se anula la cobranza).
 */
export function crearCasosDeSaldoInicial<Tx extends TxDeSaldoInicial>(
  d: DependenciasDeSaldoInicial<Tx>,
) {
  const correr = async (contexto: ContextoOperativo, trabajo: (tx: Tx) => Promise<R>) =>
    traducirErroresDelLibro(
      await repetirSiOtroGano(() => d.transacciones.ejecutar({ contexto }, trabajo), UNICAS),
      ERRORES_DEL_LIBRO,
    );

  async function cargarSaldoInicial(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarSaldoInicial,
  ): Promise<Resultado<SalidaDeSaldoInicial, ErrorDeSaldoInicial>> {
    return correr(contexto, async (tx) => {
      const previo = await prepararCaso(
        tx,
        contexto,
        d.reglas,
        DECLARACIONES_DE_SALDO_INICIAL.cargarSaldoInicial.accion,
      );
      if (!previo.ok) return previo;
      if (!esUuidCanonico(entrada.claveDeIdempotencia))
        return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
      if (
        !esUuidCanonico(entrada.clienteId) ||
        !esUuidCanonico(entrada.sucursalId) ||
        entrada.importe.moneda !== ARS ||
        entrada.importe.unidades <= 0n
      ) {
        return err("DATOS_INVALIDOS");
      }
      const alcance = exigirSucursal(
        await tx.autorizacion.sucursalesDelActor(contexto),
        sucursalId(entrada.sucursalId),
      );
      if (!alcance.ok) return alcance;
      const { empresaId, ahora } = contexto;
      const ficha = await tx.cuentasDeClientes.obtenerPorParteParaActualizar(
        empresaId,
        entrada.clienteId,
      );
      if (ficha === null) return err("CLIENTE_SIN_CUENTA_HABILITADA");

      const repetido = await tx.saldosIniciales.deLaClave(empresaId, entrada.claveDeIdempotencia);
      if (repetido !== null) {
        return repetido.parteId === entrada.clienteId &&
          repetido.importe.unidades === entrada.importe.unidades
          ? ok({ yaExistia: true })
          : err("CLAVE_REUTILIZADA");
      }
      if ((await tx.saldosIniciales.vigenteParaActualizar(empresaId, entrada.clienteId)) !== null) {
        return err("SALDO_INICIAL_YA_CARGADO");
      }
      const hoy = hoyEnArgentina(ahora);
      if (!hoy.ok) return err("VENCIMIENTO_INVALIDO");
      const vence = sumarDiasCiviles(hoy.valor, ficha.plazoDias);
      if (!vence.ok) return err("VENCIMIENTO_INVALIDO");
      const asiento = await registrarAsientoEnTx(tx, contexto, {
        parteId: entrada.clienteId,
        sentido: "A_COBRAR",
        clase: CLASE_DEL_SALDO_INICIAL,
        importe: entrada.importe,
        origen: { tipo: ORIGEN_DEL_SALDO_INICIAL, id: entrada.claveDeIdempotencia, orden: 1 },
        venceEl: vence.valor,
        clave: claveDelCargoDelSaldoInicial(entrada.claveDeIdempotencia),
        hechoEn: ahora,
        distribucion: [{ centroDeCosto: entrada.sucursalId, importe: entrada.importe }],
      });
      if (!asiento.ok) return asiento;
      await tx.saldosIniciales.insertar({
        empresa: empresaId,
        parteId: entrada.clienteId,
        sucursalId: entrada.sucursalId,
        importe: entrada.importe,
        asientoId: asiento.valor.asientoId,
        clave: entrada.claveDeIdempotencia,
        cargadoPor: previo.valor.persona,
        cargadoEn: ahora,
      });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: previo.valor.persona,
        accion: "cuenta_corriente.saldo_inicial_cargado",
        entidad: "saldo_inicial_del_cliente",
        entidadId: entrada.claveDeIdempotencia,
        despues: { parteId: entrada.clienteId, importe: importeATexto(entrada.importe) },
      });
      return ok({ yaExistia: false });
    });
  }

  async function anularSaldoInicial(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularSaldoInicial,
  ): Promise<Resultado<SalidaDeSaldoInicial, ErrorDeSaldoInicial>> {
    return correr(contexto, async (tx) => {
      const previo = await prepararCaso(
        tx,
        contexto,
        d.reglas,
        DECLARACIONES_DE_SALDO_INICIAL.anularSaldoInicial.accion,
      );
      if (!previo.ok) return previo;
      if (!esUuidCanonico(entrada.claveDeIdempotencia))
        return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
      if (!esUuidCanonico(entrada.clienteId)) return err("DATOS_INVALIDOS");
      const motivo = detalleDesdeTexto(entrada.motivo);
      if (!motivo.ok || motivo.valor === null) return err("MOTIVO_INVALIDO");
      const { empresaId, ahora } = contexto;
      const hecha = await tx.saldosIniciales.deLaAnulacion(empresaId, entrada.claveDeIdempotencia);
      if (hecha !== null) {
        return hecha.parteId === entrada.clienteId
          ? ok({ yaExistia: true })
          : err("CLAVE_REUTILIZADA");
      }
      const vigente = await tx.saldosIniciales.vigenteParaActualizar(empresaId, entrada.clienteId);
      if (vigente === null) return err("SALDO_INICIAL_NO_ENCONTRADO");
      if (vigente.id !== entrada.saldoInicialId) return err("SALDO_INICIAL_CAMBIO");
      const alcance = exigirSucursal(
        await tx.autorizacion.sucursalesDelActor(contexto),
        sucursalId(vigente.sucursalId),
      );
      if (!alcance.ok) return alcance;
      // Con cobros aplicados no se anula: el libro los soltaría y quedarían sin destino. Se toma el saldo del cargo: un cobro que llega a la vez espera.
      const estado = await tx.saldos.estadoDeAsiento(empresaId, vigente.asientoId, "bloquear");
      if (estado !== null && estado.imputado.unidades > 0n) return err("SALDO_INICIAL_CON_COBROS");
      const espejo = await anularAsientoEnTx(tx, contexto, {
        asientoId: vigente.asientoId,
        detalle: DETALLE_DE_LA_ANULACION_DEL_SALDO_INICIAL,
        clave: claveDeLaAnulacionDelSaldoInicial(entrada.claveDeIdempotencia),
      });
      if (!espejo.ok) return espejo;
      await tx.saldosIniciales.anular({
        empresa: empresaId,
        id: vigente.id,
        por: previo.valor.persona,
        en: ahora,
        asientoId: espejo.valor.asientoId,
        clave: entrada.claveDeIdempotencia,
        motivo: motivo.valor,
      });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: previo.valor.persona,
        accion: "cuenta_corriente.saldo_inicial_anulado",
        entidad: "saldo_inicial_del_cliente",
        entidadId: vigente.clave,
        antes: { importe: importeATexto(vigente.importe) },
        despues: { motivo: motivo.valor },
      });
      return ok({ yaExistia: false });
    });
  }

  /** Lo que la pantalla muestra: el nombre, si tiene cuenta y el saldo inicial vigente (con cobros aplicados no se puede anular). Solo lectura. */
  async function hojaDelSaldoInicial(
    contexto: ContextoOperativo,
    entrada: Readonly<{ clienteId: string }>,
  ): Promise<Resultado<HojaDelSaldoInicial, ErrorDeSaldoInicial>> {
    return d.transacciones.ejecutar(
      { contexto },
      async (
        tx,
      ): Promise<
        Resultado<HojaDelSaldoInicial, "DATOS_INVALIDOS" | MotivoDeRechazo | EmpresaNoOpera>
      > => {
        const previo = await prepararCaso(
          tx,
          contexto,
          d.reglas,
          DECLARACIONES_DE_CONSULTAS_DE_SALDO_INICIAL.hojaDelSaldoInicial.accion,
        );
        if (!previo.ok) return previo;
        if (!esUuidCanonico(entrada.clienteId)) return err("DATOS_INVALIDOS");
        const { empresaId } = contexto;
        const parte = await tx.partes.obtener(empresaId, entrada.clienteId);
        if (parte === null) return err("DATOS_INVALIDOS");
        const ficha = await tx.cuentasDeClientes.obtenerPorParte(empresaId, entrada.clienteId);
        const vigente = await tx.saldosIniciales.vigente(empresaId, entrada.clienteId);
        const estado =
          vigente === null ? null : await tx.saldos.estadoDeAsiento(empresaId, vigente.asientoId);
        return ok({
          nombre: parte.nombre,
          conCuenta: ficha !== null,
          vigente:
            vigente === null
              ? null
              : {
                  id: vigente.id,
                  importe: vigente.importe,
                  cargadoEn: vigente.cargadoEn,
                  conCobros: estado !== null && estado.imputado.unidades > 0n,
                },
        });
      },
    );
  }

  return { cargarSaldoInicial, anularSaldoInicial, hojaDelSaldoInicial };
}
