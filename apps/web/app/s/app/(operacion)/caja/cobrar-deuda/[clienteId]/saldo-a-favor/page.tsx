import { paginaDelSaldoAFavor } from "../../../../../../../../pantallas/saldo-a-favor";

type PropsDePagina = Readonly<{ params: Promise<{ clienteId: string }> }>;

// `/caja/cobrar-deuda/[clienteId]/saldo-a-favor`: desde «Cobrar deuda» (A-119).
export default async function PaginaDelSaldoAFavorAlCobrar({ params }: PropsDePagina) {
  const { clienteId } = await params;
  return paginaDelSaldoAFavor(clienteId);
}
