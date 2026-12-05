import type { DeclaracionDeCaso } from "../capacidades/permisos/declaracion";
import { exigirAcciones } from "../capacidades/permisos/exigir";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { ContextoOperativo } from "../contexto/contexto";
import { crearDirectorioDePartes } from "../modulos/clientes/publico";
import {
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DE_LA_NOTA,
  type TxDeConsultasDeCompras,
} from "../modulos/compras/publico";
import {
  cargosAbiertosDeLasPartes,
  estadoDeCuenta,
  saldoDeParte,
  saldoPorCentroDeCosto,
  saldosDeLasPartes,
  type LecturaDeSaldos,
  type TxDeSaldos,
} from "../modulos/saldos_de_partes/publico";
import {
  importeATexto,
  importeCero,
  restar,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";

/**
 * Las lecturas de la cuenta de los proveedores (Compras CP-5; decisiones del dueño del 20/11 y 04/12/2026): la lista de proveedores con saldo, el estado de cuenta, las facturas a pagar con su «vencida» y el desglose del saldo
 * por sucursal. Unen compras y el libro de saldos, por eso viven en la composición. TODAS exigen `comprobantes_de_proveedor.pagar` (solo gerente y administrador ven saldos) y alcance sobre TODAS las sucursales («la deuda es de la
 * empresa»: SUPUESTO conservador, DEC-COM-079; con el alcance de una o algunas, `SUCURSAL_FUERA_DE_ALCANCE` antes de leer nada). Leen en una transacción de solo lectura y filtran por la empresa del contexto; un proveedor que no
 * existe, que es de otra empresa, que no es proveedor o que está dado de baja sale `null`. Los importes salen como texto decimal en pesos (nunca `number`); «vencida» se MARCA y no bloquea nada (el día es el de Argentina).
 * Chequeo: `test/integracion/compras-cuenta-lecturas.test.ts`.
 */
export type ErrorDeLecturaDeCuentas =
  | MotivoDeRechazo
  | ErrorDePersistencia
  | "IDENTIFICADOR_INVALIDO"
  | "ORDEN_INVALIDO"
  | "FECHA_INVALIDA"
  | "SUCURSAL_FUERA_DE_ALCANCE";

export type TxDeLecturasDeCuentas = TxDeConsultasDeCompras &
  LecturaDeSaldos &
  Pick<TxDeSaldos, "asientos">;

export type DependenciasDeLecturasDeCuentas = Readonly<{
  transacciones: Transacciones<TxDeLecturasDeCuentas>;
  reglas: ReglasDeEmpresa;
}>;

/** La acción que exigen las cuatro lecturas al guard (cruce X1): la misma que pagar, que es de gerente y administrador. */
export const DECLARACIONES_DE_LECTURAS_DE_CUENTAS_DE_PROVEEDORES = {
  proveedoresConSaldo: { accion: "comprobantes_de_proveedor.pagar" },
  estadoDeCuentaDelProveedor: { accion: "comprobantes_de_proveedor.pagar" },
  facturasAPagarDelProveedor: { accion: "comprobantes_de_proveedor.pagar" },
  saldoPorSucursalDelProveedor: { accion: "comprobantes_de_proveedor.pagar" },
} as const satisfies Record<string, DeclaracionDeCaso>;

/** Por qué se ordena la lista: lo que se debe (de más a menos), la cantidad de facturas vencidas o el nombre. */
export const ORDENES_DE_PROVEEDORES_CON_SALDO = ["SALDO", "VENCIDAS", "NOMBRE"] as const;
export type OrdenDeProveedoresConSaldo = (typeof ORDENES_DE_PROVEEDORES_CON_SALDO)[number];

export type EntradaDeProveedoresConSaldo = Readonly<{
  /** Por defecto, `SALDO`. Los empates se rompen por nombre y, al final, por id: el orden es el mismo en cada lectura. */
  orden?: OrdenDeProveedoresConSaldo | undefined;
  /** Solo los que tienen alguna factura vencida. */
  soloConVencidas?: boolean | undefined;
}>;

export type ProveedorConSaldo = Readonly<{
  proveedorId: string;
  nombre: string | null;
  /** Lo que se le debe: la suma de lo pendiente de sus cargos abiertos (nunca negativo). */
  aPagar: string;
  /** Lo que queda a favor de la empresa (nunca negativo). Siempre `aPagar − saldo`. */
  aFavor: string;
  /** El saldo del libro: positivo se debe, negativo es a favor. */
  saldo: string;
  /** La suma de lo pendiente de sus cargos ya vencidos. */
  vencido: string;
  /** Cuántos de sus cargos abiertos están vencidos. */
  vencidas: number;
}>;

export type ListaDeProveedoresConSaldo = Readonly<{
  /** El día (Argentina, `AAAA-MM-DD`) al que se calcularon «vencida» y «vencido». */
  alDia: string;
  proveedores: readonly ProveedorConSaldo[];
  /** `true`: la empresa tiene más proveedores de los que la lista admite y esta no es toda; quien la muestra no la da por completa. */
  incompleta: boolean;
}>;

export type EntradaDeEstadoDeCuenta = Readonly<{
  proveedorId: string;
  /** Fecha de negocio `AAAA-MM-DD`, inclusive. Recorta las líneas, no el saldo corrido. */
  desde?: string | undefined;
  hasta?: string | undefined;
}>;

export type MovimientoDeLaCuenta = Readonly<{
  asientoId: string;
  clase: string;
  naturaleza: "ORIGINAL" | "ANULACION";
  /** Con su signo: positivo suma lo que se debe, negativo lo resta. */
  importe: string;
  /** El saldo real a ese momento (el recorte por fechas no lo cambia). */
  saldoAcumulado: string;
  fechaNegocio: string;
  /** Cuándo se registró (instante, ISO 8601 en UTC). */
  registradoEn: string;
  /** Quién lo registró (el id de la persona). */
  registradoPor: string;
  /** El motivo, en un ajuste y en su anulación; `null` en el resto. */
  detalle: string | null;
  /** Si es el espejo de una anulación, el asiento que anula. */
  anulaA: string | null;
  venceEl: string | null;
  origenTipo: string;
  origenId: string;
}>;

export type EstadoDeCuentaDelProveedor = Readonly<{
  proveedorId: string;
  movimientos: readonly MovimientoDeLaCuenta[];
  /** Cuántos movimientos había en el rango: si pasa del máximo, `movimientos` trae los MÁS RECIENTES y el saldo de cada uno sigue siendo el real. */
  total: number;
  recortado: boolean;
}>;

export type FacturaAPagar = Readonly<{
  comprobanteId: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  /** `AAAA-MM-DD`; `null` si no vence. */
  venceEl: string | null;
  total: string;
  pendiente: string;
  /** Vencida a hoy (día de Argentina): se marca y no bloquea nada. */
  vencida: boolean;
}>;

export type FacturasAPagarDelProveedor = Readonly<{
  alDia: string;
  /** Las facturas, gastos y notas de débito con algo pendiente, de la que vence primero a la última (las sin vencimiento al final). */
  facturas: readonly FacturaAPagar[];
  /** Lo pendiente de los cargos que no son un comprobante (un ajuste «Debemos más»): con las facturas suma lo que se le debe. */
  otrosCargos: string;
  /** Lo que se le debe en total: `Σ facturas + otrosCargos`. */
  aPagar: string;
}>;

export type SaldoPorSucursal = Readonly<{
  /** `null` = «sin sucursal». */
  sucursalId: string | null;
  /** Con signo: positivo se debe; negativo es a favor en esa sucursal. */
  saldo: string;
}>;

export type SaldoPorSucursalDelProveedor = Readonly<{
  proveedorId: string;
  saldo: string;
  /** Sucursal ascendente y «sin sucursal» al final; su suma es EXACTAMENTE `saldo`. */
  sucursales: readonly SaldoPorSucursal[];
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Cuántos movimientos devuelve el estado de cuenta como máximo (los más recientes): cada uno trae además quién lo registró. */
export const MAXIMO_DE_MOVIMIENTOS_DEL_ESTADO_DE_CUENTA = 500;
const directorio = crearDirectorioDePartes();
const cero = (): Importe => importeCero(ARS);
const unidades = (importe: Importe): bigint => importe.unidades;

export function crearLecturasDeCuentasDeProveedores(d: DependenciasDeLecturasDeCuentas) {
  /** Lo común de las cuatro: el guard, el alcance sobre TODAS y, antes de leer nada, la forma del pedido. */
  async function leer<T>(
    contexto: ContextoOperativo,
    trabajo: (tx: TxDeLecturasDeCuentas) => Promise<Resultado<T, ErrorDeLecturaDeCuentas>>,
  ): Promise<Resultado<T, ErrorDeLecturaDeCuentas>> {
    return d.transacciones.ejecutar(
      { contexto, aislamiento: "serializable", soloLectura: true },
      async (tx): Promise<Resultado<T, ErrorDeLecturaDeCuentas>> => {
        const permiso = await exigirAcciones(d.reglas, ["comprobantes_de_proveedor.pagar"], () =>
          tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
          return err("SUCURSAL_FUERA_DE_ALCANCE");
        }
        return trabajo(tx);
      },
    );
  }

  /**
   * El proveedor de la cuenta, o `null`. Un proveedor dado de baja SIGUE teniendo cuenta (la lista lo muestra y su deuda no desaparece); una parte anonimizada, de otra empresa, que no existe o sin el rol de proveedor, no.
   */
  async function proveedorDeLaCuenta(
    tx: TxDeLecturasDeCuentas,
    contexto: ContextoOperativo,
    proveedorId: string,
  ): Promise<string | null> {
    const parte = await tx.partes.obtener(contexto.empresaId, proveedorId);
    if (parte === null || parte.estado === "ANONIMIZADA") return null;
    const roles = await tx.partes.rolesDe(contexto.empresaId, [parte.id]);
    return roles.some((r) => r.rol === "PROVEEDOR" && r.activo) ? parte.id : null;
  }

  return {
    async proveedoresConSaldo(
      contexto: ContextoOperativo,
      entrada: EntradaDeProveedoresConSaldo = {},
    ): Promise<Resultado<ListaDeProveedoresConSaldo, ErrorDeLecturaDeCuentas>> {
      const orden = entrada.orden ?? "SALDO";
      if (!ORDENES_DE_PROVEEDORES_CON_SALDO.includes(orden)) return err("ORDEN_INVALIDO");
      const hoy = hoyEnArgentina(contexto.ahora);
      if (!hoy.ok) return err("FECHA_INVALIDA");
      return leer(contexto, async (tx) => {
        const { proveedores, incompleta } = await directorio.proveedoresDeLaEmpresa(
          tx,
          contexto.empresaId,
        );
        const ids = proveedores.map((p) => p.id);
        const saldos = new Map(
          (await saldosDeLasPartes(tx, contexto, ids, "A_PAGAR")).map((s) => [s.parteId, s.saldo]),
        );
        const aPagar = new Map<string, Importe>();
        const vencido = new Map<string, Importe>();
        const vencidas = new Map<string, number>();
        for (const c of await cargosAbiertosDeLasPartes(tx, contexto, ids, "A_PAGAR", hoy.valor)) {
          aPagar.set(c.parteId, sumar(aPagar.get(c.parteId) ?? cero(), c.pendiente));
          if (c.vencida) {
            vencido.set(c.parteId, sumar(vencido.get(c.parteId) ?? cero(), c.pendiente));
            vencidas.set(c.parteId, (vencidas.get(c.parteId) ?? 0) + 1);
          }
        }
        const filas = proveedores.flatMap((p) => {
          const saldo = saldos.get(p.id) ?? cero();
          const debemos = aPagar.get(p.id) ?? cero();
          // Lo a favor es lo que sobra de lo que se debe: el libro garantiza `aPagar − aFavor = saldo` (lo comprueba la prueba de paridad).
          const aFavor = restar(debemos, saldo);
          if (unidades(debemos) === 0n && unidades(aFavor) === 0n && unidades(saldo) === 0n) {
            return [];
          }
          const cuantas = vencidas.get(p.id) ?? 0;
          if (entrada.soloConVencidas === true && cuantas === 0) return [];
          return [
            {
              fila: {
                proveedorId: p.id,
                nombre: p.nombre,
                aPagar: importeATexto(debemos),
                aFavor: importeATexto(aFavor),
                saldo: importeATexto(saldo),
                vencido: importeATexto(vencido.get(p.id) ?? cero()),
                vencidas: cuantas,
              },
              saldo: unidades(saldo),
              vencido: unidades(vencido.get(p.id) ?? cero()),
            },
          ];
        });
        const porNombre = (a: ProveedorConSaldo, b: ProveedorConSaldo): number => {
          if (a.nombre !== b.nombre) {
            if (a.nombre === null) return 1;
            if (b.nombre === null) return -1;
            return a.nombre < b.nombre ? -1 : 1;
          }
          return a.proveedorId < b.proveedorId ? -1 : a.proveedorId > b.proveedorId ? 1 : 0;
        };
        filas.sort((a, b) => {
          if (orden === "SALDO" && a.saldo !== b.saldo) return a.saldo > b.saldo ? -1 : 1;
          if (orden === "VENCIDAS") {
            if (a.fila.vencidas !== b.fila.vencidas) return b.fila.vencidas - a.fila.vencidas;
            if (a.vencido !== b.vencido) return a.vencido > b.vencido ? -1 : 1;
          }
          return porNombre(a.fila, b.fila);
        });
        return ok({
          alDia: hoy.valor,
          proveedores: filas.map((f) => f.fila),
          incompleta,
        });
      });
    },

    async estadoDeCuentaDelProveedor(
      contexto: ContextoOperativo,
      entrada: EntradaDeEstadoDeCuenta,
    ): Promise<Resultado<EstadoDeCuentaDelProveedor | null, ErrorDeLecturaDeCuentas>> {
      if (!UUID.test(entrada.proveedorId)) return err("IDENTIFICADOR_INVALIDO");
      const rango: { desde?: FechaCivil; hasta?: FechaCivil } = {};
      for (const [clave, texto] of [
        ["desde", entrada.desde],
        ["hasta", entrada.hasta],
      ] as const) {
        if (texto === undefined) continue;
        const fecha = fechaCivilDesdeTexto(texto);
        if (!fecha.ok) return err("FECHA_INVALIDA");
        rango[clave] = fecha.valor;
      }
      return leer(contexto, async (tx) => {
        const proveedorId = await proveedorDeLaCuenta(tx, contexto, entrada.proveedorId);
        if (proveedorId === null) return ok(null);
        const lineas = await estadoDeCuenta(
          tx,
          contexto,
          proveedorId,
          "A_PAGAR",
          rango.desde,
          rango.hasta,
        );
        const visibles = lineas.slice(-MAXIMO_DE_MOVIMIENTOS_DEL_ESTADO_DE_CUENTA);
        const movimientos: MovimientoDeLaCuenta[] = [];
        for (const l of visibles) {
          const asiento = await tx.asientos.obtener(contexto.empresaId, l.asientoId);
          if (asiento === null)
            throw new Error("el estado de cuenta nombra un asiento que no existe");
          movimientos.push({
            asientoId: l.asientoId,
            clase: l.clase,
            naturaleza: l.naturaleza,
            importe: importeATexto(l.importe),
            saldoAcumulado: importeATexto(l.saldoAcumulado),
            fechaNegocio: l.fechaNegocio,
            registradoEn: l.registradoEn.toISOString(),
            registradoPor: asiento.registradoPor,
            detalle: l.detalle,
            anulaA: l.anulaA,
            venceEl: l.venceEl,
            origenTipo: l.origenTipo,
            origenId: l.origenId,
          });
        }
        return ok({
          proveedorId,
          movimientos,
          total: lineas.length,
          recortado: lineas.length > visibles.length,
        });
      });
    },

    async facturasAPagarDelProveedor(
      contexto: ContextoOperativo,
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<Resultado<FacturasAPagarDelProveedor | null, ErrorDeLecturaDeCuentas>> {
      if (!UUID.test(entrada.proveedorId)) return err("IDENTIFICADOR_INVALIDO");
      const hoy = hoyEnArgentina(contexto.ahora);
      if (!hoy.ok) return err("FECHA_INVALIDA");
      return leer(contexto, async (tx) => {
        const proveedorId = await proveedorDeLaCuenta(tx, contexto, entrada.proveedorId);
        if (proveedorId === null) return ok(null);
        const facturas: FacturaAPagar[] = [];
        let otros = cero();
        let total = cero();
        for (const cargo of await cargosAbiertosDeLasPartes(
          tx,
          contexto,
          [proveedorId],
          "A_PAGAR",
          hoy.valor,
        )) {
          total = sumar(total, cargo.pendiente);
          const esComprobante =
            cargo.origenTipo === ORIGEN_DEL_CARGO_DE_FACTURA ||
            cargo.origenTipo === ORIGEN_DE_LA_NOTA;
          const c = esComprobante
            ? await tx.comprobantesDeProveedor.obtener(contexto.empresaId, cargo.origenId)
            : null;
          if (c === null || c.proveedorId !== proveedorId) {
            otros = sumar(otros, cargo.pendiente);
            continue;
          }
          facturas.push({
            comprobanteId: c.id,
            tipo: c.tipo,
            puntoDeVenta: c.puntoDeVenta,
            numero: c.numero,
            venceEl: cargo.venceEl,
            total: c.totalSegunFactura,
            pendiente: importeATexto(cargo.pendiente),
            vencida: cargo.vencida,
          });
        }
        // De la que vence primero a la última; las sin vencimiento al final; a igual fecha, por id (el mismo orden en cada lectura).
        facturas.sort((a, b) => {
          const va = a.venceEl ?? "9999-12-31";
          const vb = b.venceEl ?? "9999-12-31";
          if (va !== vb) return va < vb ? -1 : 1;
          return a.comprobanteId < b.comprobanteId ? -1 : 1;
        });
        return ok({
          alDia: hoy.valor,
          facturas,
          otrosCargos: importeATexto(otros),
          aPagar: importeATexto(total),
        });
      });
    },

    async saldoPorSucursalDelProveedor(
      contexto: ContextoOperativo,
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<Resultado<SaldoPorSucursalDelProveedor | null, ErrorDeLecturaDeCuentas>> {
      if (!UUID.test(entrada.proveedorId)) return err("IDENTIFICADOR_INVALIDO");
      return leer(contexto, async (tx) => {
        const proveedorId = await proveedorDeLaCuenta(tx, contexto, entrada.proveedorId);
        if (proveedorId === null) return ok(null);
        return ok({
          proveedorId,
          saldo: importeATexto(await saldoDeParte(tx, contexto, proveedorId, "A_PAGAR")),
          sucursales: (await saldoPorCentroDeCosto(tx, contexto, proveedorId, "A_PAGAR")).map(
            (r) => ({ sucursalId: r.centroDeCosto, saldo: importeATexto(r.importe) }),
          ),
        });
      });
    },
  };
}
