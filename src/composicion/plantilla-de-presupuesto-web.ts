import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import { leerElPedidoDePlantilla } from "./entradas-de-presupuestos";
import { correr, generica, type DependenciasDePresupuestosWeb } from "./presupuestos-web";

/**
 * La pantalla «Plantilla del documento» (P4a), probada con la base real sin levantar Next. El permiso y el módulo los decide cada caso de uso. Guardar: primero las imágenes elegidas (repetirlas no
 * duplica: se reconocen por su contenido) y después la versión, con la clave que fijó la página. Si la versión no entra, las imágenes quedan cargadas y sin uso.
 */
export function verLaPlantilla(d: DependenciasDePresupuestosWeb, contexto: ContextoOperativo) {
  return correr(
    d,
    () => d.consultas().verPlantillaDePresupuesto(contexto),
    (vigente) =>
      vigente === null
        ? null
        : {
            version: vigente.plantilla.version,
            datos: {
              razonSocial: vigente.plantilla.razonSocial,
              cuit: vigente.plantilla.cuit,
              banco: vigente.plantilla.banco ?? "",
              tipoDeCuenta: vigente.plantilla.tipoDeCuenta ?? "",
              cbu: vigente.plantilla.cbu ?? "",
              alias: vigente.plantilla.alias ?? "",
              telefono: vigente.plantilla.telefono ?? "",
              correo: vigente.plantilla.correo ?? "",
              web: vigente.plantilla.web ?? "",
              direccion: vigente.plantilla.direccion ?? "",
              firmante: vigente.plantilla.firmante,
              cargo: vigente.plantilla.cargo,
            },
            cabecera: vigente.cabecera,
            firma: vigente.firma,
          },
  );
}

/** Una imagen elegida en el formulario y el id que le puso el servidor. */
export type ImagenElegida = Readonly<{ id: string; bytes: Uint8Array }>;

export async function guardarLaPlantilla(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  imagenes: Readonly<{ cabecera: ImagenElegida | null; firma: ImagenElegida | null }>,
) {
  const pedido = leerElPedidoDePlantilla(crudo);
  if (!pedido.ok) return generica();
  const p = pedido.valor;
  let cabeceraId = p.cabeceraId;
  let firmaId = p.firmaId;
  for (const [clase, imagen] of [
    ["CABECERA", imagenes.cabecera],
    ["FIRMA", imagenes.firma],
  ] as const) {
    if (imagen === null) continue;
    const cargada = await correr(
      d,
      () =>
        d.casosDeUso().cargarImagenDePlantilla(contexto, {
          id: imagen.id,
          clase,
          bytes: imagen.bytes,
        }),
      (salida) => salida.imagenId,
    );
    if (!cargada.ok) return cargada;
    if (clase === "CABECERA") cabeceraId = cargada.dato;
    else firmaId = cargada.dato;
  }
  // Sin firma no hay plantilla.
  if (firmaId === null) return generica();
  const firma = firmaId;
  return correr(
    d,
    async () => {
      const hecho = await d.casosDeUso().guardarPlantillaDePresupuesto(contexto, {
        id: p.claveDeGuardado,
        versionEsperada: p.versionEsperada,
        datos: p.datos,
        cabeceraId,
        firmaId: firma,
      });
      return hecho.ok ? ok(hecho.valor) : hecho;
    },
    (salida) => ({ version: salida.plantilla.version }),
  );
}
