import type { ContextoOperativo } from "../contexto/contexto";
import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  crearRepositorioDeCuentasDeClientes,
  crearRepositorioDeFacturasCargadas,
  facturaSumaDeuda,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  type CuentaDelClienteDb,
} from "../modulos/cuenta_corriente/publico";
import {
  crearLecturasDeComprobantes,
  crearLecturasDeFacturasParaCargar,
  facturacionDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import type { FacturaPasadaACuenta, LecturaDeFacturasEnCuenta } from "../modulos/reservas/publico";
import { crearLecturaDeSaldado, type SaldosDb } from "../modulos/saldos_de_partes/publico";
import { importeATexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { corteDeLaCarga } from "./corte-de-la-carga";
import { armarDerechosEnTx } from "./tx-de-caja";

/**
 * Lo que Reservas necesita saber de las facturas de una estadía para no cobrarle al huésped lo que debe una empresa: cuáles SUMAN deuda en una cuenta corriente (`facturaSumaDeuda`) y por cuánto, menos sus
 * notas de crédito autorizadas. Acá y no en Reservas: es el lugar que junta Fiscal y Cuenta corriente (y Reservas no arrastra esos módulos). Solo lee, filtrado por la empresa.
 */
export function armarFacturasEnCuentaEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): LecturaDeFacturasEnCuenta &
  Readonly<{
    /** Las mismas que `queSumanDeuda`, cada una con su comprobante y su cliente: lo que el folio nombra. */
    lasQueSumanDeuda(
      contexto: ContextoOperativo,
      ids: readonly string[],
    ): Promise<readonly FacturaPasadaACuenta[]>;
  }> {
  const paraCargar = crearLecturasDeFacturasParaCargar(db.withTables<FiscalDb>());
  const comprobantes = crearLecturasDeComprobantes(db.withTables<FiscalDb>());
  const cargadas = crearRepositorioDeFacturasCargadas(db.withTables<CuentaDelClienteDb>());
  const cuentas = crearRepositorioDeCuentasDeClientes(db.withTables<CuentaDelClienteDb>());
  const derechos = armarDerechosEnTx(db);
  const saldado = crearLecturaDeSaldado(db.withTables<SaldosDb>());
  const lasQueSumanDeuda = async (contexto: ContextoOperativo, ids: readonly string[]) => {
    if (ids.length === 0) return [];
    const { empresaId } = contexto;
    const corte = corteDeLaCarga(await derechos.deLaEmpresa(contexto));
    const facturas: FacturaPasadaACuenta[] = [];
    for (const id of ids) {
      const factura = await paraCargar.deLaFactura(empresaId, id);
      if (factura === null || factura.aCuenta === null) continue;
      const marca = await cargadas.deLaFactura(empresaId, id);
      const ficha =
        factura.clienteId === null
          ? null
          : await cuentas.obtenerPorParte(empresaId, factura.clienteId);
      const suma = facturaSumaDeuda({
        marca: marca?.resultado ?? null,
        clienteId: factura.clienteId,
        aCuenta: true,
        creadoEn: factura.creadoEn,
        corte,
        conCuenta: ficha !== null,
      });
      if (!suma) continue;
      const { acreditadoFirme } = await facturacionDeComprobantes(
        comprobantes,
        empresaId,
        [id],
        ARS,
      );
      facturas.push({
        comprobanteId: id,
        clienteId: factura.clienteId,
        creadoEn: factura.creadoEn,
        aCuenta: importeATexto(factura.aCuenta),
        aCuentaEsElTotal: factura.aCuentaEsElTotal,
        acreditado: importeATexto(acreditadoFirme),
      });
    }
    return facturas;
  };
  const cubiertoPorLosCobros: LecturaDeFacturasEnCuenta["cubiertoPorLosCobros"] = async (
    { empresaId },
    ids,
    cobros,
  ) => {
    const cargadasEnElLibro = await saldado.deLosCargos(
      empresaId,
      ORIGEN_DEL_CARGO_DE_FACTURA,
      ids,
    );
    const cubierto = new Map(
      ids.filter((id) => cargadasEnElLibro.has(id)).map((id) => [id, new Map<string, string>()]),
    );
    // Cobro por cobro: hace falta saber cuál cubre, para no contarlo otra vez en una factura sin cargar.
    for (const { cobroId, asientoId } of cobros) {
      const suyo = await saldado.imputadoDesde(empresaId, ORIGEN_DEL_CARGO_DE_FACTURA, ids, [
        asientoId,
      ]);
      for (const [id, importe] of suyo) cubierto.get(id)?.set(cobroId, importeATexto(importe));
    }
    return cubierto;
  };
  return { queSumanDeuda: lasQueSumanDeuda, lasQueSumanDeuda, cubiertoPorLosCobros };
}
