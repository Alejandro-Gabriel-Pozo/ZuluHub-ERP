import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/** 0420 cuelga de las habitaciones, los bloqueos, las estadías y los armados: las pruebas que revierten esas migraciones la revierten antes y la vuelven a aplicar al final. */
export const revertirLosRecursosDeAgenda = (): Promise<string> =>
  readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones/0420_revertir_recursos_de_agenda.sql"),
    "utf8",
  );
export const aplicarLosRecursosDeAgenda = (): Promise<string> =>
  readFile(join(CARPETA_DE_MIGRACIONES, "0420_recursos_de_agenda.sql"), "utf8");
