import { redirect } from "next/navigation";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLaCartaEnLinea,
  nuevaClaveDeCarta,
  sucursalDeLaCarta,
} from "../../../../../../servidor/carta-en-linea";
import { ofertaDeLaCartaEnLinea } from "../../../../../../servidor/modulos";
import { cargarLosPlatos } from "../../../../../../servidor/platos-de-la-carta";
import { armarLaCartaEnLinea } from "../../../../../../ui/plantillas/carta/modelo-de-carta-en-linea";
import {
  armarLosPlatos,
  PARTE_SIN_SECCION,
  type ParteElegida,
} from "../../../../../../ui/plantillas/carta/modelo-de-platos-de-la-carta";
import { ListaDePlatos } from "../../../../../../ui/plantillas/carta/ListaDePlatos.cliente";
import { PantallaDeCartaEnLinea } from "../../../../../../ui/plantillas/carta/PantallaDeCartaEnLinea";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { estadoDeLaCartaAccion, guardarLosTextosAccion } from "../../../acciones-de-carta-en-linea";
import {
  guardarLaFotoDelPlatoAccion,
  moverElRenglonAccion,
  ocultarOMostrarElPlatoAccion,
} from "../../../acciones-de-platos-de-la-carta";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

/** La parte que pide la dirección: sin `seccion` (o con algo que no es texto), la Portada; `sin`, los sin sección; cualquier otro texto, el id de una sección (lo valida el servidor). */
function parteDe(direccion: Record<string, string | string[] | undefined>): ParteElegida {
  const seccion = direccion["seccion"];
  if (typeof seccion !== "string" || seccion === "") return { tipo: "PORTADA" };
  return { tipo: "SECCION", seccionId: seccion === PARTE_SIN_SECCION ? null : seccion };
}

// `/catalogo/carta-en-linea`: la carta en línea de UNA sucursal (maqueta `carta-en-linea.html`, aprobada: filas 60 y 70 de `decisiones-del-dueno-2026-11.md`; por partes, maqueta «Carta en línea con
// secciones» v2, DEC-CAT-048). La sucursal la fija el servidor (la elegida en el dispositivo, o la única abierta); sin ninguna, se pide elegirla en la pantalla que ya existe (`/sucursal`), nunca se
// asume «todas». La empresa y la persona las pone el servidor y los permisos (`vidrieras.ver` y, para cambiar algo, `vidrieras.editar` / `publicar_en_linea` / `retirar_de_linea`; los platos,
// `productos.ver` y `productos.editar`) los decide la consulta o el caso de uso; sin permiso o sin la perilla `vidriera_por_qr` sale el motivo del guard. Sin `productos.ver` no hay chips (solo la
// Portada). La página fija UNA clave de creación al abrirse y liga a las acciones la carta, la sucursal mostrada y su versión: el doble toque y el reintento son una sola alta. Las flechas y la hoja
// de cada plato llevan ligados la sección, la versión de su orden, la lista como se ve, el producto y su versión (no viajan en un campo).
export default async function PaginaDeLaCartaEnLinea({ searchParams }: PropsDePagina) {
  const parte = parteDe(await searchParams);
  return pantallaDeOperacion({ titulo: "catalogo.carta.titulo" }, async ({ contexto }) => {
    const sucursalId = await sucursalDeLaCarta(contexto);
    if (sucursalId === "") redirect("/sucursal");
    const respuesta = await cargarLaCartaEnLinea(contexto, sucursalId);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const dato = respuesta.dato;
    const carta = armarLaCartaEnLinea(dato, await ofertaDeLaCartaEnLinea(contexto));
    const existente = dato.carta;
    const platos = await cargarLosPlatos(contexto, {
      sucursalId,
      ...(parte.tipo === "SECCION" ? { seccionId: parte.seccionId } : {}),
    });
    const armados = platos.ok ? armarLosPlatos(platos.dato, parte, carta.portada) : null;
    const lista = armados?.lista ?? null;
    return (
      <PantallaDeCartaEnLinea
        carta={carta}
        accionDeGuardar={guardarLosTextosAccion.bind(null, {
          cartaId: existente === null ? nuevaClaveDeCarta() : existente.id,
          sucursalId,
          versionEsperada: existente === null ? null : existente.version,
        })}
        accionDeEstado={
          existente === null || carta.alternar === null
            ? null
            : estadoDeLaCartaAccion.bind(null, {
                cartaId: existente.id,
                sucursalId,
                versionEsperada: existente.version,
                estado: carta.alternar.estadoPedido,
              })
        }
        partes={armados?.partes ?? []}
        {...(armados === null || lista === null
          ? {}
          : {
              seccion: (
                <ListaDePlatos
                  lista={lista}
                  textos={armados.hoja}
                  accionDeMover={
                    lista.movimiento === null
                      ? null
                      : moverElRenglonAccion.bind(null, lista.movimiento)
                  }
                  accionesDe={Object.fromEntries(
                    lista.filas.flatMap((f) =>
                      f.hoja === null
                        ? []
                        : [
                            [
                              f.hoja.productoId,
                              {
                                guardar: guardarLaFotoDelPlatoAccion.bind(null, {
                                  productoId: f.hoja.productoId,
                                  versionEsperada: f.hoja.version,
                                }),
                                ocultar: ocultarOMostrarElPlatoAccion.bind(
                                  null,
                                  f.hoja.productoId,
                                  !f.hoja.oculto,
                                ),
                              },
                            ],
                          ],
                    ),
                  )}
                />
              ),
            })}
      />
    );
  });
}
