import { randomUUID } from "node:crypto";
import { anticiposDelComprobante } from "../../../../../../../pantallas/anticipos-del-comprobante";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  cargarLaFichaDelGasto,
  cargarLasSalidasDelGasto,
  cargarLasSucursalesDelGasto,
  puedeAjustarLaImputacion,
  puedeAnularUnGasto,
  puedeMarcarUnaSalida,
} from "../../../../../../../servidor/gastos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeFichaDeGasto } from "../../../../../../../ui/plantillas/compras/gastos/PantallaDeFichaDeGasto";
import { textosDeGastos } from "../../../../../../../ui/plantillas/compras/gastos/textos-de-gastos";
import { rutaDelGasto } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { textosDeNuevaCompra } from "../../../../../../../ui/plantillas/compras/nueva/textos-de-nueva-compra";
import {
  anularGastoAccion,
  anularMarcaAccion,
  marcarSalidaAccion,
} from "../../../../acciones-de-gastos";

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
  return pantallaDeOperacion(
    { titulo: "compras.gasto.titulo_lista", actual: "gastos" },
    async ({ contexto }) => {
      const ficha = await cargarLaFichaDelGasto(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      // «Esa salida ya tiene factura» (GS-MARCA): solo se lee con alguno de sus dos permisos (el operador no ve nada). Si la lectura se rechaza la ficha sigue sin ese bloque; el servidor vuelve a decidir al actuar.
      // Cada acción lleva su propia clave de idempotencia: nace con la lectura, así que un doble toque es UN envío y un rechazo (que vuelve a leer la ficha) trae otra.
      const puedeMarcar = await puedeMarcarUnaSalida(contexto);
      const puedeAnularMarca = await puedeAnularUnGasto(contexto);
      const salidas =
        puedeMarcar || puedeAnularMarca ? await cargarLasSalidasDelGasto(contexto, id) : null;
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
          {...(salidas?.ok === true
            ? {
                salidas: {
                  candidatas: salidas.dato.candidatas.map((c) => ({
                    ...c,
                    accion: puedeMarcar
                      ? marcarSalidaAccion.bind(
                          null,
                          ficha.dato.comprobanteId,
                          c.salidaId,
                          randomUUID(),
                        )
                      : null,
                  })),
                  marcadas: salidas.dato.marcadas.map((m) => ({
                    ...m,
                    accion: puedeAnularMarca
                      ? anularMarcaAccion.bind(
                          null,
                          ficha.dato.comprobanteId,
                          m.marcaId,
                          randomUUID(),
                        )
                      : null,
                  })),
                },
              }
            : {})}
          anticipos={await anticiposDelComprobante(
            contexto,
            ficha.dato.comprobanteId,
            rutaDelGasto(ficha.dato.comprobanteId),
          )}
        />
      );
    },
  );
}
