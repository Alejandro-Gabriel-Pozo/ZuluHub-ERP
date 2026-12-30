"use client";

import { PantallaDeCobroConCaja } from "./PantallaDeCobroConCaja.cliente";
import type { PropsDePantallaDeCobro } from "./props-de-la-pantalla-de-cobro";
import type { CobroRecuperado, RegistroDelCobro } from "./useCobroRegistrado.cliente";

type Props = Readonly<
  Pick<
    PropsDePantallaDeCobro,
    "preparado" | "textos" | "cobrar" | "anular" | "imprimir" | "deLaDivision"
  > & {
    recuperado: CobroRecuperado;
    registro: RegistroDelCobro;
    /** «Nueva venta» o «Volver». */
    alTerminar: () => void;
    /** `true` si la cuenta es de una mesa: el último botón es «Volver» y el aviso de antes de anular habla de la mesa. */
    deMesa: boolean;
  }
>;

/** El resultado del cobro que quedó registrado antes de recargar (DEC-VEN-165): la MISMA vista de Cobrar, abierta en su resultado; no hay nada que volver a cobrar. */
export function VistaDelCobroRecuperado({
  recuperado,
  registro,
  alTerminar,
  deMesa,
  ...resto
}: Props) {
  return (
    <PantallaDeCobroConCaja
      {...resto}
      cuenta={[]}
      total={recuperado.venta.total}
      recuperada={recuperado}
      registro={registro}
      cuentaExistente={deMesa ? { cuentaId: recuperado.cuentaId } : undefined}
      alVolver={alTerminar}
      alNuevaVenta={alTerminar}
    />
  );
}
