import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import { leerElPedidoDePlantilla } from "./entradas-de-presupuestos";
import { correr, generica, type DependenciasDePresupuestosWeb } from "./presupuestos-web";

/**
 * La pantalla «Plantilla del documento» (P4a), probada con la base real sin levantar Next. El permiso y el módulo los decide cada caso de uso. Guardar: primero la imagen elegida (repetirla no
 * duplica: se reconoce por su contenido) y después la versión, con la clave que fijó la página. Si la versión no entra, la imagen queda cargada y sin uso.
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
              banco: vigente.plantilla.banco ?? "",
              tipoDeCuenta: vigente.plantilla.tipoDeCuenta ?? "",
              cbu: vigente.plantilla.cbu ?? "",
              alias: vigente.plantilla.alias ?? "",
              firmante: vigente.plantilla.firmante,
              cargo: vigente.plantilla.cargo,
              titular: vigente.plantilla.titular ?? "",
            },
            firma: vigente.firma,
          },
  );
}

/**
 * La razón social que se propone como titular SOLO mientras no hay ninguna plantilla guardada (DEC-VEN-136: se puede borrar, y borrado queda borrado); `""` en otro caso o si no se puede leer.
 */
export async function proponerElTitular(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  hayPlantilla: boolean,
): Promise<string> {
  if (hayPlantilla) return "";
  const r = await correr(
    d,
    () => d.consultas().verTitularPropuesto(contexto),
    (razonSocial) => razonSocial ?? "",
  );
  return r.ok ? r.dato : "";
}

/** Una imagen elegida en el formulario y el id que le puso el servidor. */
export type ImagenElegida = Readonly<{ id: string; bytes: Uint8Array }>;

export async function guardarLaPlantilla(
  d: DependenciasDePresupuestosWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
  imagen: ImagenElegida | null,
) {
  const pedido = leerElPedidoDePlantilla(crudo);
  if (!pedido.ok) return generica();
  const p = pedido.valor;
  let firmaId = p.firmaId;
  if (imagen !== null) {
    const cargada = await correr(
      d,
      () =>
        d.casosDeUso().cargarImagenDePlantilla(contexto, { id: imagen.id, bytes: imagen.bytes }),
      (salida) => salida.imagenId,
    );
    if (!cargada.ok) return cargada;
    firmaId = cargada.dato;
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
        firmaId: firma,
      });
      return hecho.ok ? ok(hecho.valor) : hecho;
    },
    (salida) => ({ version: salida.plantilla.version }),
  );
}
