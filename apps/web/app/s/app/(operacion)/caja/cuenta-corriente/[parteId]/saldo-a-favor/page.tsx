import { paginaDelSaldoAFavor } from "../../../../../../../../pantallas/saldo-a-favor";

type PropsDePagina = Readonly<{ params: Promise<{ parteId: string }> }>;

// `/caja/cuenta-corriente/[parteId]/saldo-a-favor`: desde la ficha de la cuenta.
export default async function PaginaDelSaldoAFavor({ params }: PropsDePagina) {
  const { parteId } = await params;
  return paginaDelSaldoAFavor(parteId);
}
