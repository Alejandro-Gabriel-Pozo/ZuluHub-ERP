# Plan B: anular algo que ya se envió (aprobado por el dueño el 25/12/2026)

Aprobación relevada por la sesión orquestadora el 25/12/2026. Textos aprobados: los 15 de §11, con dos cambios: «Volvió al stock o no se preparó» y «Demasiados intentos. Probá de nuevo en {n} minutos o pedile a otra persona que autorice.»

## Cambios del dueño sobre el plan de abajo

- Antes de mostrar la cuenta el mozo anula lo enviado con motivo, salvo los «artículos de control» (botellas caras), que piden autorización desde que se envían (etapa 3).
- Clave personal de mínimo 6 dígitos, sin secuencias obvias; autoriza y desbloquea un equipo donde esa persona ya inició sesión; nunca para entrar desde un equipo nuevo; cambiarla pide la contraseña.
- Autorizan gerente y administrador, editable por empresa.
- Con la cuenta mostrada pide autorización cualquier acción que baje lo que se va a cobrar. Dividir la cuenta no, si la suma no cambia.
- Destino: «Volvió al stock o no se preparó» / «Se perdió o se consumió».
- Cuenta cobrada sin haberla mostrado, con algo enviado anulado: va a «Para revisar».
- El reporte muestra cuántas veces usó cada persona «No hay quien autorice».
- Anular un ticket cobrado (etapa 2): se repone todo como hoy; si no se va a volver a cobrar, se pregunta el destino; motivo nuevo «Se cargó mal: era una promo».

## 0. Lo que choca con lo construido (leer primero)

1. **El stock no «vuelve»: todavía no salió.** Se descuenta recién al cerrar la cuenta, y solo lo vigente (`ventas/casos-de-uso/cerrar-cuenta.ts:111`). Hoy, si se anula el vino antes de cobrar, el sistema nunca se entera de que la botella salió. Entonces:
   - «Volvió al stock» = no se mueve nada.
   - «Se perdió o se consumió» = hay que **descontarlo** ahí mismo (salida nueva).
2. **«La cuenta mostrada» no existe.** Los documentos son solo `COMANDA`, `ANULACION` y `TICKET` (`comandas/dominio/impresion.ts:19`). No hay precuenta ni registro. Hay que crearla. Si el mozo muestra la pantalla sin tocar el botón, no queda rastro: eso no lo puede evitar el sistema.
3. **«Autorizar» sin frenar no es una barrera.** Con la salida «sin nadie que autorice», cualquiera puede saltear la autorización. Es un **registro que se revisa**, no un candado. Es lo que pide el criterio; lo dejo dicho.
4. **No alcanza con cubrir lo enviado.** No se puede cobrar con platos sin enviar (`comandas/casos-de-uso/lineas-de-comanda.ts:101`), así que alguien puede cargar, mostrar la cuenta, **no enviar**, quitar libremente y cobrar menos. Propongo: **con la cuenta mostrada, quitar cualquier línea (enviada o no) pide autorización.**
5. **Hay otras dos puertas que sacan plata** y van en el mismo reporte: «cerrar sin consumo» (solo gerente y administrador) y anular un ticket ya cobrado (los tres roles, y además permiso de devolver).

## 1. Qué pasa hoy (respuestas)

| Pregunta                                | Hoy                                                                                                                                                    | Dónde                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| ¿Se puede sacar algo enviado?           | Sí, entero o en parte                                                                                                                                  | `comandas/casos-de-uso/anulaciones.ts:86`                              |
| ¿Quién?                                 | Gerente, administrador y **operador** (incluido el que cobra)                                                                                          | `capacidades/permisos/permisos-de-ventas.ts:11`                        |
| ¿Pide motivo?                           | Sí, texto libre obligatorio                                                                                                                            | `ventas/casos-de-uso/anular-linea.ts:33`                               |
| ¿Qué queda?                             | Línea ANULADA (quién, cuándo, motivo), aviso «no preparar» (cantidad y lo que queda) y auditoría. **No queda el importe congelado**, ni si se autorizó | `anulaciones.ts:86`, tabla `aviso_de_anulacion` (`0038_salon.sql:621`) |
| ¿Hay reporte o pantalla que lo muestre? | No encontré ninguna: el registro está, nadie lo ve                                                                                                     | búsqueda de `ITEM_ENVIADO_ANULADO` y `LINEA_ANULADA`                   |
| ¿Se registra la cuenta mostrada?        | No                                                                                                                                                     | —                                                                      |
| ¿El stock vuelve solo?                  | No hace falta antes de cobrar (no salió). Al anular un **ticket cobrado** sí se repone **todo**, aunque se haya consumido                              | `anular-ticket.ts:279`                                                 |
| ¿Antes de enviar?                       | El mozo quita libre («Quitar»)                                                                                                                         | `anulaciones.ts:327`                                                   |
| ¿Anular contra cobrar a la vez?         | Pasa una sola. **Verificado**, ya tiene prueba                                                                                                         | `test/integracion/salon-division-ultimo-plato.test.ts:174`             |

**No verificado:** que la pantalla de conteo permita contar solo algunos artículos (el modelo de datos sí guarda por artículo); cómo se ven las anulaciones en las exportaciones.

## 2. Reglas propuestas

| Momento                         | Quién       | Motivo | Segunda persona                  | Stock                        |
| ------------------------------- | ----------- | ------ | -------------------------------- | ---------------------------- |
| Sin enviar, cuenta no mostrada  | el mozo     | no     | no                               | nada                         |
| Enviado, cuenta no mostrada     | con permiso | sí     | no                               | elige destino                |
| Cualquiera, **cuenta mostrada** | con permiso | sí     | **sí** (o queda «sin autorizar») | elige destino si fue enviado |

- Quien anula **nunca** autoriza (lo impide la base, no solo la pantalla).
- El importe anulado = total antes − total después, calculado en la misma operación y **congelado** (cubre combos y anulaciones parciales).
- «Cuenta mostrada» se decide en el servidor, dentro de la misma transacción: nunca lo dice la tablet.

## 3. Cómo se autoriza en segundos

**Recomiendo A primero, B después.**

- **A. Clave personal en el mismo equipo.** El encargado toca su nombre y pone su clave. Unos 5 segundos. No depende de su celular ni de avisos.
- **B. Desde su celular.** Necesita la campanita (la planifica Auditoría), avisos y esperar. Segunda etapa.

Seguridad de A:

- Clave guardada solo como hash; se cambia cada persona la suya.
- Intentos limitados y bloqueo temporal; los intentos fallidos se guardan aunque la operación se rechace.
- La autorización sirve **una sola vez y solo para esa anulación** (cuenta, línea y cantidad). No abre sesión ni deja nada habilitado.
- Límite honesto: si el encargado dice su clave, el sistema no lo detecta. El reporte muestra cuántas veces autorizó cada uno y a quién.

**Si no hay quien autorice:** botón «No hay quien autorice». Se anula igual, queda `sin autorizar` a nombre de quien la hizo, primera en «Para revisar».

## 4. Que no trabajen varios con la misma sesión

Hoy: la sesión se cierra a los **15 minutos** sin uso (aviso a los 12) y a las 8 horas (`experiencia/inactividad.ts:19`, `vigencia-de-sesion.ts:27`). No hay cambio rápido de usuario. En un salón, 15 minutos es eterno.

Propuesta (criterio general, configurable por empresa):

1. El nombre de quien está usando, siempre a la vista, con **«Cambiar de usuario»** en un toque.
2. Marcar un equipo como **compartido**: se **bloquea** a los N segundos sin uso (propongo 90) y se desbloquea con la clave personal. Lo escrito no se pierde.
3. Lo sensible (autorizar) pide clave siempre, esté quien esté.
4. No se puede impedir que dos compartan una clave. Se ve: el reporte por usuario y horario.

La clave personal es un **segundo modo de ingreso**: toca seguridad y necesita tu OK (pregunta 2).

## 5. Datos (solo tablas nuevas; nada destructivo)

Todas: `id uuid DEFAULT uuidv7()`, `empresa_id` + `sucursal_id`, RLS por empresa, **solo inserción** (también para el dueño de la base), `fecha_negocio` por jornada, importes `numeric(18,2)` con `moneda`, auditoría en la misma transacción.

**`cuenta_mostrada`**: cuenta, número correlativo por sucursal, hora, quién, total, medio (`PANTALLA`|`PAPEL`), clave de idempotencia + huella. Única: (empresa, clave).
**`cuenta_mostrada_linea`**: foto de cada línea (id de línea, descripción, cantidad, importe).

**`anulacion_posterior`** (un hecho = una fila):

- cuenta, línea, aviso, cantidad, importe, motivo;
- `anulada_por`, `anulada_en`;
- `enviada` (sí/no), `cuenta_mostrada_id` (o nulo);
- `destino` (`VOLVIO`|`SE_PERDIO`|`NO_APLICA`);
- `requiere_autorizacion`, `autorizada_por`, `autorizada_en`.
- Restricciones: **única (empresa, línea)**; `autorizada_por <> anulada_por`; destino obligatorio si fue enviada.

«Después de enviar», «con cuenta mostrada» y «sin autorizar» son **la misma fila** leída por sus columnas: no hay copias y no puede aparecer dos veces.

**`cobro_menor_que_lo_mostrado`**: ticket, cuenta mostrada, total mostrado, total cobrado, diferencia, **parte explicada por anulaciones** y lo no explicado. Única (empresa, ticket). Hijo con los productos que faltan.

- La bandeja muestra este hecho **solo si queda diferencia sin explicar**; si todo está explicado, ya está la anulación (SUPUESTO).
- Seguir las líneas que se mudan al unir, dividir o cambiar de mesa (`linea_unida`, `linea_copiada`): si no, da falsos faltantes.
- Una cuenta dividida compara la suma de sus hijas.

**`autorizacion_puntual`** y **`clave_personal`** (hash, intentos, bloqueo).

**Para la bandeja (Auditoría):** lee estas dos tablas. La marca «revisado» va en una tabla suya, **única por (tipo de hecho, id)**, y su restricción compara contra `anulada_por`: nadie revisa lo propio. Ofrezco exponer `hecho_por` en ambas.

**Parte C (M1):** «cerrar sin cobrar» no debe crear filas en `anulacion_posterior` por cada plato si ya crea su propio hecho; hay que acordarlo antes de construir (si no, el mismo hecho sale dos veces).

## 6. Stock al anular

- `VOLVIO`: nada.
- `SE_PERDIO`: salida por `MERMA` según la receta de lo anulado, con origen = la anulación (repetir no descuenta dos veces), en la **misma transacción**.
- Sin control de stock: solo queda el registro.
- Si queda negativo, **no frena** (SUPUESTO: el cliente está esperando).
- Anular un **ticket cobrado** hoy repone todo. Propongo preguntar destino ahí también, en una etapa posterior.

## 7. Reporte

Por **usuario, producto y día** (jornada), con cantidad e importe, y filtros: después de enviado, con cuenta mostrada, sin autorizar, perdido. Columna «quién autorizó». Incluye aparte «cerrar sin consumo» y tickets anulados. Lo ve quien tenga el permiso nuevo «ver anulaciones»; **nadie revisa lo propio**.

## 8. Lo que el sistema no ve (nunca cargan el vino)

El conteo sirve: es por artículo. Propuesta: cada sucursal marca **artículos de control** (botellas caras); al cerrar el día se piden contar esos pocos, con la diferencia contra lo esperado. En el cierre aparece como control que **informa** y no bloquea (SUPUESTO). Reutiliza el conteo físico y sus motivos de diferencia. Etapa aparte; antes hay que verificar que la pantalla acepte un conteo parcial.

## 9. Configuración por empresa (no hay nada de un cliente en particular)

- Pedir autorización con cuenta mostrada: sí/no (arranca en **sí**).
- Quién anula y quién autoriza: permisos, editables en Roles.
- Equipo compartido y segundos para bloquear.
- Artículos de control por sucursal.

El caso del vino es **una prueba de aceptación**, no una regla.

## 10. Maqueta

```
Mesa 7                                    Sofía ▸ Cambiar de usuario
 1  Vino de la casa        $ 18.400   [Anular]
 2  Milanesas              $ 12.000   [Anular]
 Total                     $ 30.400
 [ Mostrar la cuenta ]                [ Cobrar ]
 Cuenta N.º 214 · 21:40 · $ 30.400

── Anular «Vino de la casa» ──────────────────
 La cuenta ya se mostró. Tiene que autorizar otra persona.
 Cantidad  [1]
 Motivo    [                         ]
 ¿Qué pasó con el producto?
   ( ) Volvió al stock
   ( ) Se perdió o se consumió
 Autoriza  [ Elegí una persona ▾ ]   Clave [ • • • • ]
 [ Cancelar ]              [ Anular ]
 No hay quien autorice
```

## 11. Textos nuevos (para marcar OK o CAMBIAR; ninguno está aprobado)

| #   | Dónde            | Texto                                                     | OK / CAMBIAR |
| --- | ---------------- | --------------------------------------------------------- | ------------ |
| 1   | Botón en la mesa | Mostrar la cuenta                                         |              |
| 2   | Renglón          | Cuenta N.º {numero} · {hora} · {importe}                  |              |
| 3   | Hoja             | La cuenta ya se mostró. Tiene que autorizar otra persona. |              |
| 4   | Hoja             | ¿Qué pasó con el producto?                                |              |
| 5   | Opción           | Volvió al stock                                           |              |
| 6   | Opción           | Se perdió o se consumió                                   |              |
| 7   | Hoja             | Autoriza                                                  |              |
| 8   | Hoja             | Clave                                                     |              |
| 9   | Enlace           | No hay quien autorice                                     |              |
| 10  | Aviso            | La clave no es correcta.                                  |              |
| 11  | Aviso            | Probá de nuevo en unos minutos.                           |              |
| 12  | Encabezado       | Cambiar de usuario                                        |              |
| 13  | Reporte          | Anulaciones                                               |              |
| 14  | Reporte          | Sin autorizar                                             |              |
| 15  | Reporte          | Cobrado menos de lo mostrado                              |              |

Se reutilizan: «Anular», «Motivo», «Cantidad», «Cancelar», «Cobrar».

## 12. Decisiones a registrar (no las creo ahora)

`DEC-VEN` (anulación y destino), `DEC-SAL` (cuenta mostrada), `DEC-IDE` (autorizar, ver anulaciones, clave personal), `DEC-STK` (salida por merma al anular). Hay cuota por PR: se reparten entre etapas.

## 13. Pruebas que vas a ver

| Prueba                                      | Resultado                                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Doble clic en «Anular»                      | una anulación, un aviso, una salida de stock                                                   |
| Anular y cobrar a la vez                    | pasa una sola; el que pierde ve el aviso y la cuenta actualizada                               |
| «Mostrar la cuenta» a la vez que otro anula | o la foto no incluye lo anulado, o la anulación pide autorización; nunca un hueco              |
| Doble clic en «Mostrar la cuenta»           | un solo número                                                                                 |
| Autorizarse a sí mismo                      | rechazado, también contra la base                                                              |
| Usar dos veces la misma autorización        | rechazado                                                                                      |
| Revisar dos veces el mismo hecho            | una sola marca (restricción de la bandeja)                                                     |
| Revisar lo propio                           | rechazado                                                                                      |
| Anular antes y después de la hora de corte  | cada una en su jornada                                                                         |
| Cuenta dividida o unida después de mostrada | no inventa faltantes                                                                           |
| Otra empresa                                | no ve ni toca nada                                                                             |
| El caso del vino                            | mostrada $ 30.400, anular el vino pide otra persona; sin ella, queda «sin autorizar» y primera |

Cada regla con plata además contra la base real y con dos actores a la vez.

## 14. Etapas (un PR cada una)

1. Registro de la anulación con importe y destino, salida de stock por pérdida, reporte. **Ya cierra el agujero de visibilidad.**
2. «Mostrar la cuenta» y «cobrado menos de lo mostrado».
3. Autorización con clave personal y «sin autorizar».
4. Equipo compartido: bloqueo y cambio de usuario.
5. Artículos de control en el cierre.

Migraciones solo aditivas. Las anulaciones viejas no se convierten a la tabla nueva (no tienen importe congelado ni destino): el reporte arranca desde la etapa 1.

## 15. Preguntas (solo lo que cambia datos, plata o permisos)

1. Antes de mostrar la cuenta, ¿el **mozo** sigue pudiendo anular lo enviado solo con motivo, como hoy? _Propongo que sí._
2. ¿Aprobás una **clave personal corta** para autorizar y desbloquear? Es un segundo modo de ingreso. _Propongo que sí, con las protecciones de §3._
3. ¿Quién autoriza por defecto? _Propongo gerente y administrador, editable por empresa._

## 16. Supuestos que declaro

- «Mostrada» es cuando se toca «Mostrar la cuenta» (no al entrar a «Cobrar»).
- El día de una anulación es la jornada en que se anula, no la de la cuenta.
- La autorización desde el celular queda para después.
- La venta rápida de mostrador no tiene envío ni cuenta mostrada: fuera de alcance.
