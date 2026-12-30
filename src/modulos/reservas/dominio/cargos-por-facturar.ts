/**
 * QUÉ CARGO DE UNA CUENTA ESTÁ POR FACTURAR, en un solo lugar: lo usan quien factura la estadía (`cargosAFacturarEnTx`) y la lista de pendientes. Vivo (ni inverso ni anulado), de esa estadía y sin
 * una factura que siga valiendo (eso lo dice la base). Previene: que la lista ofrezca un cargo que la pantalla de facturar no ofrece, o al revés.
 */
type CargoDeCuenta = Readonly<{
  id: string;
  estadiaId: string;
  anulaCargoId: string | null;
  anuladoPorId: string | null;
}>;

export function cargosPorFacturar<C extends CargoDeCuenta>(
  cargos: readonly C[],
  estadiaId: string,
  facturados: ReadonlySet<string>,
): C[] {
  return cargos.filter(
    (c) =>
      c.estadiaId === estadiaId &&
      c.anulaCargoId === null &&
      c.anuladoPorId === null &&
      !facturados.has(c.id),
  );
}
