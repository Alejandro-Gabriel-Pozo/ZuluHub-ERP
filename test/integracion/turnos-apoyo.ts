import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

const leer = (...nombres: string[]): Promise<string> =>
  Promise.all(nombres.map((n) => readFile(join(CARPETA_DE_MIGRACIONES, n), "utf8"))).then((sqls) =>
    sqls.join("\n"),
  );

/** 0420 (y 0421, que cuelga de ella) dependen de las habitaciones, los bloqueos, las estadías y los armados: las pruebas que revierten esas migraciones las revierten antes y las vuelven a aplicar al final. */
export const revertirLosRecursosDeAgenda = (): Promise<string> =>
  leer(
    "reversiones/0431_revertir_configuracion_y_mesas_reservables.sql",
    "reversiones/0430_revertir_reserva_de_mesa.sql",
    "reversiones/0421_revertir_turnos_y_ocupacion_de_franja.sql",
    "reversiones/0420_revertir_recursos_de_agenda.sql",
  );
export const aplicarLosRecursosDeAgenda = (): Promise<string> =>
  leer(
    "0420_recursos_de_agenda.sql",
    "0421_turnos_y_ocupacion_de_franja.sql",
    "0430_reserva_de_mesa.sql",
    "0431_configuracion_y_mesas_reservables.sql",
  );
