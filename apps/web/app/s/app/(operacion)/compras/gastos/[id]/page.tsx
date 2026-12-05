import { anticiposDelComprobante } from "../../../../../../../pantallas/anticipos-del-comprobante";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  cargarLaFichaDelGasto,
  cargarLasSucursalesDelGasto,
  puedeAjustarLaImputacion,
  puedeAnularUnGasto,
} from "../../../../../../../servidor/gastos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeFichaDeGasto } from "../../../../../../../ui/plantillas/compras/gastos/PantallaDeFichaDeGasto";
import { textosDeGastos } from "../../../../../../../ui/plantillas/compras/gastos/textos-de-gastos";
import { rutaDelGasto } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { textosDeNuevaCompra } from "../../../../../../../ui/plantillas/compras/nueva/textos-de-nueva-compra";
import { anularGastoAccion } from "../../../../acciones-de-gastos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// `/compras/gastos/[id]`: la ficha de un gasto (Compras GS-2) con «Ajustar imputación» y «Anular» (GS-3), que se ofrecen solo con su permiso y con el gasto sin anular; el servidor vuelve a decidir al actuar. Un gasto que no existe, es de otra empresa o no es un gasto sale igual (el genérico); sin `gastos.ver` o con alcance
// acotado también. El id lo trae la dirección y el servidor lo valida (un UUID que no es de la empresa no existe). `repetido` (opcional) es el gasto parecido que avisó el servidor al guardar: solo muestra el aviso y un
// enlace; no abre nada por sí mismo (la ficha de destino vuelve a pedir el permiso).
export default async function PaginaDeUnGasto({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { repetido } = await searchParams;
  return pantallaDeOperacion({ titulo: "compras.gasto.titulo_lista" }, async ({ contexto }) => {
    const ficha = await cargarLaFichaDelGasto(contexto, id);
    if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
    return (
      <PantallaDeFichaDeGasto
        ficha={ficha.dato}
        textos={textosDeGastos()}
        deLaFactura={textosDeNuevaCompra()}
        sucursales={await cargarLasSucursalesDelGasto(contexto)}
        repetidoDe={typeof repetido === "string" && UUID.test(repetido) ? repetido : null}
        acciones={{
          puedeAjustar: await puedeAjustarLaImputacion(contexto),
          puedeAnular: await puedeAnularUnGasto(contexto),
        }}
        accionDeAnular={anularGastoAccion.bind(null, ficha.dato.comprobanteId)}
        anticipos={await anticiposDelComprobante(
          contexto,
          ficha.dato.comprobanteId,
          rutaDelGasto(ficha.dato.comprobanteId),
        )}
      />
    );
  });
}
