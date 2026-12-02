# Propuesta de cambio a `CLAUDE.md`: 5.º workflow de un cliente («Cargar la carta de un cliente»)

El permiso del entorno me **denegó** editar `CLAUDE.md` desde la sesión «Script de carga» (como pasó con el flujo de perillas): requiere la aprobación del dueño en la sesión. No lo esquivé: dejo el
parche acá, listo para aplicar. **Cuando se aplique, este archivo se borra** (es una propuesta, no una regla).

Fuente de la autorización: el orquestador comunicó que el dueño autorizó, el 02/12/2026, el flujo y la excepción de `CLAUDE.md` para el 5.º workflow, y aceptó el login efímero miembro de `pedernal_app`.
No tengo la cita textual del dueño: por eso el parche dice «sin cita textual»; si hay una, se la pone.

Los chequeos ya están en el PR y pasan con la lista de cinco: `test/arquitectura/workflows-y-neon.test.ts` (la lista `CON_CADENA_DEL_DUENO` y la prueba que fija que los workflows de cliente son
exactamente cinco), `test/arquitectura/workflow-cargar-carta-de-cliente.test.ts` (las cerraduras del workflow, una violación inyectada por cada una) y `test/arquitectura/rol-efimero-de-carga.test.ts`
(la lista exacta de DDL del login efímero).

## Cambio 1: quién y cuándo (en «Ninguna sesión escribe en la base `production`», párrafo «Excepción»)

Reemplazar

```
el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»):
```

por

```
el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, autorizado y comunicado por el orquestador, sin cita textual):
```

## Cambio 2: qué hace el quinto

Reemplazar

```
reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) pueden usar
```

por

```
reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) pueden usar
```

## Cambio 3: el chequeo (mismo párrafo, última oración)

Reemplazar

```
con estos cuatro nombres de cliente y
  ninguno más; la prueba fija además que son exactamente cuatro)
```

por

```
con estos cinco nombres de cliente y
  ninguno más; la prueba fija además que son exactamente cinco; `workflow-cargar-carta-de-cliente.test.ts` fija las cerraduras del quinto, con una violación inyectada por cada una, y `rol-efimero-de-carga.test.ts` la lista exacta de DDL: solo `CREATE ROLE` y `DROP ROLE` de un rol `carga_tmp_<hex>` miembro de `pedernal_app`, sin superusuario, `BYPASSRLS` ni crear roles, y ninguna otra DDL; la firma con ese login la acota `FORMA_DEL_ROL_DE_CARGA` en `contexto-firmado.ts`)
```

## Por qué hizo falta tocar el firmante (para que lo vea quien revise)

`contexto_firmado()` (migración 0001) exige que el claim `u` del token sea igual a `session_user`. El login efímero entra con su propio nombre, así que `crearTransacciones` acepta un `rolDeSesion` opcional
(solo con la forma `carga_tmp_<16 hex>` y solo en la puerta operativa) y firma `u` con ese nombre. La base no cambia (sin migración) y el chequeo `u = session_user` sigue, así que un token firmado para el
login efímero no sirve en ninguna otra sesión ni al revés (lo demuestra `test/integracion/rol-efimero-de-carga.test.ts`).
