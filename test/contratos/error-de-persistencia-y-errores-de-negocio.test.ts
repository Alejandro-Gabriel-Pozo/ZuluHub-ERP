import { describe, expect, it } from "vitest";
import {
  validarFormulario,
  type EntradaDeFormulario,
} from "../../src/plataforma/captacion/dominio/formulario";
import { esErrorDePersistencia } from "../../src/puertos/transacciones";

/**
 * Los únicos errores de negocio con `tipo` del sistema (formulario de captación; comprobado el 24/12/2026 mirando el tipo de cada `err(...)` con el compilador) no se toman como errores de la base.
 * Previene: que un error de negocio se traduzca o se repita como si fuera un choque en la base.
 */
describe("esErrorDePersistencia y los errores de negocio con `tipo`", () => {
  it("los errores de negocio con `tipo` del formulario de captación no son errores de la base", () => {
    const vigentes = { terminos: ["v1"], privacidad: ["v1"], avisoDeMedicion: ["v1"] };
    const entrada = {
      versionDeTerminos: "vieja",
      versionDePrivacidad: "v1",
      versionDeAvisoDeMedicion: "v1",
      medicionConsentida: false,
      nombreContacto: "",
      correo: "",
      nombreNegocio: "",
      rubro: "",
      provincia: "",
      telefono: "",
      cuit: "",
      aceptaTerminosYPrivacidad: false,
    } as unknown as EntradaDeFormulario;
    const vencida = validarFormulario(entrada, vigentes);
    const invalida = validarFormulario({ ...entrada, versionDeTerminos: "v1" }, vigentes);
    for (const [r, tipo] of [
      [vencida, "PAGINA_VENCIDA"],
      [invalida, "FORMA_INVALIDA"],
    ] as const) {
      expect(r).toMatchObject({ ok: false, error: { tipo } });
      expect(!r.ok && esErrorDePersistencia(r.error)).toBe(false);
    }
  });
});
