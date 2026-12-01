import { PestanasDeSeccion } from "../../patrones/PestanasDeSeccion";
import type { PestanaDeCaja } from "./lista-de-caja";

/** Las tres pestañas de la configuración de caja (maqueta `medios.html`, 09/11/2026): Medios de pago, Cuentas de cobro y Cajas. */
export function PestanasDeCaja({ pestanas }: Readonly<{ pestanas: readonly PestanaDeCaja[] }>) {
  return <PestanasDeSeccion pestanas={pestanas} />;
}
