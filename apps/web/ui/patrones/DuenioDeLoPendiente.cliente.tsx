"use client";

import { useEffect } from "react";
import { declararDuenio } from "./pendientes-de-confirmar";

/** Quién está usando la pestaña: lo sin confirmar de otra persona o empresa se olvida (DEC-VEN-171). */
export function DuenioDeLoPendiente({ quien }: Readonly<{ quien: string }>) {
  useEffect(() => {
    declararDuenio(quien);
  }, [quien]);
  return null;
}
