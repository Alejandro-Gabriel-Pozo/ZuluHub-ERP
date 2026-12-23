import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLasDiferencias,
  PIDEN_UN_DOCUMENTO,
  puedeResolverDiferencias,
} from "../../../../../../servidor/diferencias";
import { EnlaceDeAccion } from "../../../../../../ui/componentes/EnlaceDeAccion";
import { puedeConfigurarTolerancias } from "../../../../../../servidor/tolerancias-de-compras";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { paginaSiguienteDe } from "../../../../../../ui/patrones/paginacion-por-cursor";
import { HojaDeCambiarLoPedido } from "../../../../../../ui/plantillas/compras/diferencias/HojaDeCambiarLoPedido.cliente";
import { HojaDeResolverDiferencia } from "../../../../../../ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente";
import { filasDeDiferencias } from "../../../../../../ui/plantillas/compras/diferencias/modelo-de-diferencias";
import { PantallaDeListaDeDiferencias } from "../../../../../../ui/plantillas/compras/diferencias/PantallaDeListaDeDiferencias";
import { textosDeDiferencias } from "../../../../../../ui/plantillas/compras/diferencias/textos-de-diferencias";
import {
  direccionDeLasDiferencias,
  rutaDeLaDiferencia,
  RUTA_DE_TOLERANCIAS,
} from "../../../../../../ui/plantillas/compras/rutas-de-compras";
import { cambiarLoPedidoAccion, resolverDiferenciaAccion } from "../../../acciones-de-diferencias";

// `/compras/diferencias`: las diferencias de la conciliación (por defecto las abiertas) y «Resolver». La dirección solo aporta el estado (`estado`) y el cursor (`despues`); la empresa, el permiso y el alcance los decide el servidor.
export default async function PaginaDeLasDiferencias({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  return pantallaDeOperacion(
    { titulo: "roles.accion.diferencias_de_compra.ver", actual: "diferencias-de-compra" },
    async ({ contexto }) => {
      const lista = await cargarLasDiferencias(contexto, parametros);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      const textos = textosDeDiferencias();
      const puede = await puedeResolverDiferencias(contexto);
      const configura = await puedeConfigurarTolerancias(contexto);
      const { estado, siguiente, diferencias } = lista.dato;
      const opciones = Object.entries(textos.resoluciones).map(([valor, etiqueta]) => ({
        valor,
        etiqueta,
      }));
      return (
        <PantallaDeListaDeDiferencias
          filas={filasDeDiferencias(diferencias, textos)}
          estado={estado}
          tolerancias={
            configura ? (
              <EnlaceDeAccion href={RUTA_DE_TOLERANCIAS} variante="secundaria">
                {textos.tolerancias}
              </EnlaceDeAccion>
            ) : null
          }
          textos={textos}
          paginaSiguiente={paginaSiguienteDe(siguiente, textos.paginaSiguiente, (cursor) =>
            direccionDeLasDiferencias(estado, cursor),
          )}
          accionDe={(fila) =>
            puede && fila.esperaDocumento ? (
              <>
                <EnlaceDeAccion href={rutaDeLaDiferencia(fila.diferenciaId)}>
                  {textos.vincular}
                </EnlaceDeAccion>
                <HojaDeCambiarLoPedido
                  accion={cambiarLoPedidoAccion.bind(null, fila.diferenciaId)}
                  opciones={opciones.filter((o) => PIDEN_UN_DOCUMENTO.includes(o.valor))}
                  textos={{
                    cambiar: textos.cambiar,
                    motivo: textos.motivo,
                    sinElegir: textos.sinElegir,
                    cancelar: textos.cancelar,
                    cerrarHoja: textos.cerrarHoja,
                  }}
                />
              </>
            ) : puede && fila.seResuelve ? (
              <HojaDeResolverDiferencia
                accion={resolverDiferenciaAccion.bind(null, fila.diferenciaId)}
                opciones={opciones}
                textos={{
                  resolver: textos.resolver,
                  motivo: textos.motivo,
                  sinElegir: textos.sinElegir,
                  cancelar: textos.cancelar,
                  cerrarHoja: textos.cerrarHoja,
                }}
              />
            ) : null
          }
        />
      );
    },
  );
}
