"use client";

import { AreaDeTexto } from "../../componentes/AreaDeTexto";
import { CampoImporte } from "../../componentes/CampoImporte";
import type { IvaImpresoEscrito } from "./modelo-de-iva-impreso";

/**
 * «IVA según la factura» (A-68): un importe por alícuota del comprobante, opcional, y el motivo en cuanto hay uno escrito. La pantalla no compara ni suma: la tolerancia y el motivo obligatorio los
 * decide el servidor, que al rechazar dice qué hacer.
 */
export function CamposDelIvaImpreso({
  alicuotas,
  valor,
  alCambiar,
  textos,
}: Readonly<{
  alicuotas: readonly string[];
  valor: IvaImpresoEscrito;
  alCambiar: (valor: IvaImpresoEscrito) => void;
  textos: Readonly<{ ivaImpreso: Readonly<Record<string, string>>; motivo: string }>;
}>) {
  const hayAlguno = alicuotas.some((a) => (valor.importes[a] ?? "") !== "");
  return (
    <>
      {alicuotas.map((alicuota) => (
        <CampoImporte
          key={alicuota}
          dato="iva-impreso-de-factura"
          etiqueta={textos.ivaImpreso[alicuota] ?? alicuota}
          valor={valor.importes[alicuota] ?? ""}
          alCambiar={(importe) => {
            alCambiar({ ...valor, importes: { ...valor.importes, [alicuota]: importe } });
          }}
        />
      ))}
      {hayAlguno ? (
        <AreaDeTexto
          dato="motivo-de-iva-impreso"
          etiqueta={textos.motivo}
          valor={valor.motivo}
          alCambiar={(motivo) => {
            alCambiar({ ...valor, motivo });
          }}
        />
      ) : null}
    </>
  );
}
