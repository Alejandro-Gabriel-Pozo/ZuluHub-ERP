import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

const leer = (...nombres: string[]): Promise<string> =>
  Promise.all(nombres.map((n) => readFile(join(CARPETA_DE_MIGRACIONES, n), "utf8"))).then((sqls) =>
    sqls.join("\n"),
  );

/** 0420 (y 0421 y 0422, que cuelgan de ella) dependen de las habitaciones, los bloqueos, las estadías y los armados: las pruebas que revierten esas migraciones las revierten antes y las vuelven a aplicar al final. */
export const revertirLosRecursosDeAgenda = (): Promise<string> =>
  leer(
    "reversiones/0425_revertir_alta_de_profesionales.sql",
    "reversiones/0422_revertir_servicios_de_turno.sql",
    "reversiones/0421_revertir_turnos_y_ocupacion_de_franja.sql",
    "reversiones/0420_revertir_recursos_de_agenda.sql",
  );
export const aplicarLosRecursosDeAgenda = (): Promise<string> =>
  leer(
    "0420_recursos_de_agenda.sql",
    "0421_turnos_y_ocupacion_de_franja.sql",
    "0422_servicios_de_turno.sql",
    "0425_alta_de_profesionales.sql",
  );
