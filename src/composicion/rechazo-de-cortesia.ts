import type { CodigoDeVentas } from "../capacidades/experiencia/respuesta-de-ventas";
import { texto } from "../capacidades/vocabulario/vocabulario";

/** El rechazo de `cortesias.dar` como sale a la pantalla, con el nombre del permiso igual que en «Roles» (DEC-PAN-138). Lo usan el cobro del mostrador y el salón. */
export const rechazoDeCortesia = () =>
  ({
    codigo: "VENTAS_SIN_PERMISO_DE_CORTESIA" satisfies CodigoDeVentas,
    parametros: { permiso: texto({}, "roles.accion.cortesias.dar") },
  }) as const;
