import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { esRechazoDelPeriodo } from "../../../../../../../../src/composicion/periodo-de-compras";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarElGastoPorRubroDeLaPantalla } from "../../../../../../servidor/gasto-por-rubro";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDelGastoPorRubro } from "../../../../../../ui/plantillas/compras/gasto-por-rubro/PantallaDelGastoPorRubro";
import { textosDeCompras } from "../../../../../../ui/plantillas/compras/textos-de-compras";

// `/compras/gasto-por-rubro`: «Gasto por rubro y sucursal» (GS-4), solo lectura: gastos de Compras y salidas de Caja por rubro, sucursal y mes, con los totales, la nota del IVA y las salidas con factura, y el enlace «Exportar». Quien no tiene
// `gastos.ver` y `costos.ver` ve el genérico (la lectura rechaza antes de leer); cada uno ve solo las filas de sus sucursales. La dirección solo aporta el período (`desde` y `hasta`); sin las dos fechas solo se ve el formulario: no se supone un período.
const primero = (v: string | string[] | undefined): string | null =>
  typeof v === "string" && v !== "" ? v : null;

export default async function PaginaDelGastoPorRubro({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const desde = primero(parametros["desde"]);
  const hasta = primero(parametros["hasta"]);
  return pantallaDeOperacion(
    { titulo: "compras.gasto_por_rubro.titulo", actual: "gasto-por-rubro" },
    async ({ contexto }) => {
      const informe =
        desde === null || hasta === null
          ? null
          : await cargarElGastoPorRubroDeLaPantalla(contexto, { desde, hasta });
      // Un período rechazado no tira la pantalla: queda el formulario con lo elegido y el motivo debajo.
      const rechazo = informe !== null && !informe.ok ? informe.error : null;
      if (rechazo !== null && !esRechazoDelPeriodo(rechazo.codigo)) {
        return <ErrorDelDetalle error={rechazo} />;
      }
      return (
        <PantallaDelGastoPorRubro
          informe={informe?.ok === true ? informe.dato : null}
          textos={textosDeCompras()}
          titulo={texto({}, "compras.gasto_por_rubro.titulo")}
          tituloDeLasSalidasConFactura={texto({}, "compras.gasto_por_rubro.salidas_con_factura")}
          desde={desde}
          hasta={hasta}
          motivo={rechazo === null ? null : <ErrorDelDetalle error={rechazo} />}
        />
      );
    },
  );
}
