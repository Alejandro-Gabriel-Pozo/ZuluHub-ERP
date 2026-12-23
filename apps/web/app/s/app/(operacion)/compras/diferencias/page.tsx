import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLasDiferencias,
  puedeResolverDiferencias,
} from "../../../../../../servidor/diferencias";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { paginaSiguienteDe } from "../../../../../../ui/patrones/paginacion-por-cursor";
import { HojaDeResolverDiferencia } from "../../../../../../ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente";
import { filasDeDiferencias } from "../../../../../../ui/plantillas/compras/diferencias/modelo-de-diferencias";
import { PantallaDeListaDeDiferencias } from "../../../../../../ui/plantillas/compras/diferencias/PantallaDeListaDeDiferencias";
import { textosDeDiferencias } from "../../../../../../ui/plantillas/compras/diferencias/textos-de-diferencias";
import { direccionDeLasDiferencias } from "../../../../../../ui/plantillas/compras/rutas-de-compras";
import { resolverDiferenciaAccion } from "../../../acciones-de-diferencias";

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
      const { estado, siguiente, diferencias } = lista.dato;
      const opciones = Object.entries(textos.resoluciones).map(([valor, etiqueta]) => ({
        valor,
        etiqueta,
      }));
      return (
        <PantallaDeListaDeDiferencias
          filas={filasDeDiferencias(diferencias, textos)}
          estado={estado}
          textos={textos}
          paginaSiguiente={paginaSiguienteDe(siguiente, textos.paginaSiguiente, (cursor) =>
            direccionDeLasDiferencias(estado, cursor),
          )}
          accionDe={(fila) =>
            puede && fila.seResuelve ? (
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
