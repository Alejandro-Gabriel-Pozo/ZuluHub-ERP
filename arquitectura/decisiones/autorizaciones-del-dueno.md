# Autorizaciones y citas del dueño (actas)

Extraídas de CLAUDE.md el 22/12/2026. Las citas van tal cual, sin corregir. «Sin cita textual»: CLAUDE.md menciona la decisión o el rol del dueño sin transcribir sus palabras.
La línea de origen se copia literal; los números de línea son los de ese día.

## A-01. Encabezado del archivo (idioma y rol del dueño)

- Fecha: sin fecha (rol del dueño)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 3):

```text
Idioma: español rioplatense. El dueño define el negocio y no programa; la calidad técnica es responsabilidad
```

## A-02. Antes de entregar, solo comprobaciones rápidas locales (`previo`)

- Fecha: 17/11/2026
- Cita: «4.-si»
- Origen (CLAUDE.md, línea 14):

```text
  (dueño, 17/11/2026, «4.-si»). `previo` (dueño, 26/11/2026, «Sí a las dos, a tu recomendación») previene las 26 ejecuciones rojas del CI en dos días por olvido local
```

## A-03. Antes de entregar, solo comprobaciones rápidas locales (`previo`)

- Fecha: 26/11/2026
- Cita: «Sí a las dos, a tu recomendación»
- Origen (CLAUDE.md, línea 14):

```text
  (dueño, 17/11/2026, «4.-si»). `previo` (dueño, 26/11/2026, «Sí a las dos, a tu recomendación») previene las 26 ejecuciones rojas del CI en dos días por olvido local
```

## A-04. Antes de entregar, solo comprobaciones rápidas locales (`previo`)

- Fecha: 26/11/2026
- Cita: «Si»
- Origen (CLAUDE.md, línea 17):

```text
  **Excepción de tiempo (dueño, 26/11/2026, «Si»):** si el último paso de `previo` (`vitest related`, las pruebas del diff) pasa de 20 minutos, se puede empujar con todos los pasos
```

## A-05. Antes de entregar, solo comprobaciones rápidas locales (`previo`)

- Fecha: 26/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 21):

```text
  **Sin repetir `previo` después de reintegrar (dueño, 26/11/2026):** si un PR ya corrió `previo` completo, no se repite después de traer la integración; se empuja directo, el CI hace el resto y solo se corren las pruebas puntuales de los archivos con conflicto. Previene: las reintegraciones reiniciaban 20 minutos o más por PR. Chequeo: proceso (se avisa en el PR); `previo.test.ts` solo afirma que `CLAUDE.md` lleva la regla.
```

## A-06. CI liviano RETIRADO

- Fecha: 25/11/2026 (retirado el 27/11/2026)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 29):

```text
- **CI liviano RETIRADO (dueño, 25/11/2026; retirado el 27/11/2026).** El CI liviano (un PR hacia `integracion/modulos-v2` sin mutación, Estabilidad ni CodeQL, y con la web solo si el cambio la tocaba) existió mientras
```

## A-07. Parar la línea

- Fecha: 17/11/2026; ampliada el 25/11/2026; reescrita el 26/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 34):

```text
- **Parar la línea (dueño, 17/11/2026, ampliada el 25/11/2026; reescrita el 26/11/2026 al retirar la integración).** Si la nocturna de `main` (`ci.yml`, `schedule` 06:17 UTC: mutación
```

## A-08. Parar la línea

- Fecha: 19/12/2026
- Cita: «Sí, siempre que la corrida nocturna avise cuando falla y no falle en silencio»
- Registro: DEC-CI-006
- Origen (CLAUDE.md, línea 40):

```text
  **La nocturna avisa (dueño, 19/12/2026, «Sí, siempre que la corrida nocturna avise cuando falla y no falle en silencio»).** `aviso-de-nocturna-roja.yml` abre un issue, o comenta en el abierto, cuando el `schedule` del CI en `main` no termina en verde, y menciona y asigna al dueño. No cubre que GitHub no dispare el `schedule`: la mirada de la mañana sigue. Previene: una nocturna roja que falla en silencio. Chequeo: `test/arquitectura/aviso-de-nocturna-roja.test.ts`.
```

## A-09. Borradores, compatibilidad con `main` y reintento del CI

- Fecha: 01/12/2026
- Cita: «Si»
- Origen (CLAUDE.md, línea 41):

```text
- **Borradores, compatibilidad con `main` y reintento del CI (dueño, 01/12/2026, «Si»).** Un pull request en BORRADOR corre solo lo rápido (estático, guardián, seguridad, flujos, dependencias y el plan de mutación); las pruebas con Postgres, Estabilidad, la mutación, la web, los
```

## A-10. Borradores, compatibilidad con `main` y reintento del CI

- Fecha: sin fecha (check requerido)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 43):

```text
  `compat-con-main.yml` publica el estado «compat-con-main» (lo rápido de arquitectura sobre el merge con la `main` de hoy) en cada pull request listo, al empujar y cada vez que `main` avanza. Verifica en un job con solo `contents: read`, sin token ni caché (corre código del pull request) y publica desde OTRO job sin checkout (un pull request no puede falsificar estados); el dueño lo suma como check requerido en el ruleset de `main`.
```

## A-11. Pruebas sin azar

- Fecha: 01/12/2026
- Cita: «Si»
- Origen (CLAUDE.md, línea 46):

```text
- **Pruebas sin azar (dueño, 01/12/2026, «Si»).** Una prueba no afirma `.not.toMatch(/1000|…/)` ni `.not.toContain("77")` sobre un texto de `JSON.stringify(...)`: los UUID al azar del mismo JSON contienen esos dígitos de vez en cuando y la prueba falla sin que nada cambie (#681, 30/11/2026); se miran las
```

## A-12. Topes de tiempo de las pruebas que recorren archivos

- Fecha: 01/12/2026
- Cita: «Si»
- Origen (CLAUDE.md, línea 49):

```text
- **Topes de tiempo de las pruebas que recorren archivos (dueño, 01/12/2026, «Si»).** Toda prueba de `test/arquitectura/` e `test/integracion/`, y cualquier otra que lista el repositorio o lanza un proceso (`globSync`, `readdirSync`, `execFileSync`…), corre con 60 s de tope en vez de los 5 s de vitest
```

## A-13. Datos con lectores medidos en el plan de la mutación

- Fecha: 01/12/2026
- Cita: «Si»
- Origen (CLAUDE.md, línea 52):

```text
- **Datos con lectores medidos en el plan de la mutación (dueño, 01/12/2026, «Si» a las medidas 1 a 3 de reducir el costo del CI).** Un pull request que solo cambia un archivo de datos (`arquitectura/pantallas/funciones.json`, `arquitectura/deuda/*.json`, el registro de decisiones, los catálogos congelados, workflows que no son `ci.yml`) ya no corre los 145 grupos por «lo que el grafo no explica»:
```

## A-14. Reintentos de la infraestructura del CI

- Fecha: 01/12/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 57):

```text
- **Reintentos de la infraestructura del CI (dueño, 01/12/2026).** `reintento-por-runner-caido.yml` reintenta UNA vez también un job que falló SOLO en un paso de preparación (preparar el job, checkout, Node, instalación, Chromium) con «Connection timed out», «Temporary failure in name resolution» o «TLS handshake timeout» en su log; los jobs que instalan Playwright configuran antes `apt` con reintentos y tope de espera
```

## A-15. Relajaciones de pruebas

- Fecha: 25/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 59):

```text
- **Relajaciones de pruebas (dueño, 25/11/2026).** El cliente tendrá 1 o 2 personas operando por sucursal como máximo, así que se corre menos de lo que el CI
```

## A-16. Mutación por nivel

- Fecha: 25/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 64):

```text
- **Mutación por nivel (dueño, 25/11/2026).** Todo grupo de `arquitectura/mutacion/*.json` declara su `nivel` y el umbral de mutación sale de `arquitectura/niveles-de-mutacion.json`:
```

## A-17. Variables de entorno y secretos: nunca se escriben valores acá

- Fecha: sin fecha
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 74):

```text
- **Variables de entorno y secretos: nunca se escriben valores acá.** Las maneja el dueño en Vercel y Neon.
```

## A-18. Ninguna sesión escribe en la base `production`

- Fecha: 2026-11-16
- Cita: «respaldos A»
- Origen (CLAUDE.md, línea 82):

```text
- **Ninguna sesión escribe en la base `production` (dueño, 2026-11-16, «respaldos A»).** Ningún agente, sesión, herramienta (incluido el MCP
```

## A-19. Ninguna sesión escribe en la base `production`

- Fecha: sin fecha (borrar y restaurar lo hace el dueño)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 85):

```text
  el dueño, en la consola. Las migraciones llegan a producción solo por `migrar.yml`, con su aprobación y con un **snapshot previo
```

## A-20. Ninguna sesión escribe en la base `production`

- Fecha: 27/11/2026
- Cita: «SI a tus recomendaciones»
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-21. Ninguna sesión escribe en la base `production`

- Fecha: 27/11/2026 (tercer workflow)
- Cita: «Si»
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-22. Ninguna sesión escribe en la base `production`

- Fecha: 01/12/2026 (cuarto)
- Cita: «Si»
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-23. Ninguna sesión escribe en la base `production`

- Fecha: 01/12/2026 (cuarto)
- Cita: «APRUEBO LO QUE NECESITE SER APROBADO»
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-24. Ninguna sesión escribe en la base `production`

- Fecha: 02/12/2026 (quinto)
- Cita: «Si si»
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-25. Ninguna sesión escribe en la base `production`

- Fecha: 10/12/2026 (sexto)
- Cita: «autorizo el workflow»
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-26. Ninguna sesión escribe en la base `production`

- Fecha: 14/12/2026 (octavo)
- Cita: «Si»
- Registro: DEC-CI-004
- Origen (CLAUDE.md, línea 92):

```text
  **Excepción (dueño, 27/11/2026, «SI a tus recomendaciones»; el tercer workflow, dueño, 27/11/2026, «Si»; el cuarto, dueño, 01/12/2026, «Si» y «APRUEBO LO QUE NECESITE SER APROBADO»; el quinto, dueño, 02/12/2026, «Si si»; el sexto, dueño, 10/12/2026, «autorizo el workflow»; el octavo, dueño, 14/12/2026, «Si»):** `alta-de-cliente.yml` (que escribe en la base del hotel: administrador de plataforma, plan, marca, dominios, empresa y módulos),
```

## A-27. Ninguna sesión escribe en la base `production`

- Fecha: 10/12/2026 (`facturar_antes_de_cobrar`)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 95):

```text
  solo **inserciones** de ajustes, «la última decisión manda», reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `activar-modulos-de-cliente.yml` (que agrega módulos al plan y a la empresa del hotel y enciende perillas INTERRUPTOR con el login temporal del rol de plataforma: solo **inserciones** y solo con casos de uso de plataforma existentes; los módulos salen de una lista cerrada calculada del catálogo (los `disponible` no obligatorios) y las perillas son todas las INTERRUPTOR del catálogo menos una lista cerrada de excepciones en el código (hoy vacía; `facturar_antes_de_cobrar` entra por decisión del dueño, 10/12/2026), nunca los límites; modos `ver` sin escribir, `aplicar` y `desactivar` con módulos elegidos y `todo`, cada uno con su frase; con auditoría de plataforma y de la empresa) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) y `respaldar-cliente.yml` (**séptimo, dueño, 13/12/2026, «Si confirmo respaldar cliente»**: copia de seguridad a demanda, de SOLO LECTURA; abre una transacción `REPEATABLE READ READ ONLY`, exporta su foto con `pg_export_snapshot` y arma el manifiesto [filas y huella por tabla] DENTRO de esa misma transacción; `pg_dump` vuelca esa misma foto; una restauración de control en un `postgres:18` descartable del runner recalcula el manifiesto y lo compara, y si no coincide no cifra ni sube nada; cifra siempre con `gpg --symmetric AES256` antes de entregar la copia, por artefacto de la corrida y, opcional, a un bucket privado de Cloudflare R2; sin `NEON_API_KEY` ni `NEON_PROJECT_ID`: no crea, borra, resetea ni restaura ramas o snapshots) y `cargar-entorno-consola-de-cliente.yml` (**octavo, dueño, 14/12/2026, «Si»; DEC-CI-004**: pone en marcha la consola de plataforma del hotel en SOLO LECTURA, en `consola-hdn.pedernal.com.ar` y el proyecto de Vercel `pedernal-plataforma-hdn`; da login con vigencia de 90 días **solo** a `pedernal_plataforma_lectura` y a `pedernal_autenticacion_plataforma` —**nunca** a `pedernal_plataforma`, que sigue sin login: si lo tuviera, no se carga nada— e instala una clave de contexto propia de la consola; escribe sus variables en Vercel sin que nadie vea ningún valor; modos `ver` sin escribir y `aplicar` con su frase `CARGAR CONSOLA CLIENTE-HDN`; su única DDL es `ALTER ROLE … LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` sobre esos dos roles; sin `NEON_API_KEY` ni snapshot) y `cargar-materias-primas-de-cliente.yml` (**noveno, dueño, 16/12/2026, «si tiene mi mergea» y «cuando este verde mergees, asi puedo correr el CI»; DEC-CAT-068**: carga las materias primas del hotel con los casos de uso del catálogo y del stock (`crearProductoRapido` y `controlarArticulo`); mismo patrón que la carta: la cadena del dueño solo LEE la identidad y crea y borra el login efímero `carga_tmp_<hex>`, miembro de `pedernal_app`, que escribe solo por los casos de uso y a nombre de la persona del contexto; modos `ver` sin escribir y `aplicar` con su frase `CARGAR MATERIAS PRIMAS CLIENTE-HDN` + los 8 primeros dígitos del id de la empresa; solo agrega: lo ya cargado se saltea y un nombre repetido con otro id se rechaza sin escribir; sin `NEON_API_KEY` ni snapshot; sus cerraduras las fija `workflow-cargar-materias-primas-de-cliente.test.ts`) pueden usar `PEDERNAL_DB_DUENO_DIRECTA` de **un solo** ambiente:
```

## A-28. Ninguna sesión escribe en la base `production`

- Fecha: 13/12/2026 (séptimo)
- Cita: «Si confirmo respaldar cliente»
- Origen (CLAUDE.md, línea 95):

```text
  solo **inserciones** de ajustes, «la última decisión manda», reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `activar-modulos-de-cliente.yml` (que agrega módulos al plan y a la empresa del hotel y enciende perillas INTERRUPTOR con el login temporal del rol de plataforma: solo **inserciones** y solo con casos de uso de plataforma existentes; los módulos salen de una lista cerrada calculada del catálogo (los `disponible` no obligatorios) y las perillas son todas las INTERRUPTOR del catálogo menos una lista cerrada de excepciones en el código (hoy vacía; `facturar_antes_de_cobrar` entra por decisión del dueño, 10/12/2026), nunca los límites; modos `ver` sin escribir, `aplicar` y `desactivar` con módulos elegidos y `todo`, cada uno con su frase; con auditoría de plataforma y de la empresa) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) y `respaldar-cliente.yml` (**séptimo, dueño, 13/12/2026, «Si confirmo respaldar cliente»**: copia de seguridad a demanda, de SOLO LECTURA; abre una transacción `REPEATABLE READ READ ONLY`, exporta su foto con `pg_export_snapshot` y arma el manifiesto [filas y huella por tabla] DENTRO de esa misma transacción; `pg_dump` vuelca esa misma foto; una restauración de control en un `postgres:18` descartable del runner recalcula el manifiesto y lo compara, y si no coincide no cifra ni sube nada; cifra siempre con `gpg --symmetric AES256` antes de entregar la copia, por artefacto de la corrida y, opcional, a un bucket privado de Cloudflare R2; sin `NEON_API_KEY` ni `NEON_PROJECT_ID`: no crea, borra, resetea ni restaura ramas o snapshots) y `cargar-entorno-consola-de-cliente.yml` (**octavo, dueño, 14/12/2026, «Si»; DEC-CI-004**: pone en marcha la consola de plataforma del hotel en SOLO LECTURA, en `consola-hdn.pedernal.com.ar` y el proyecto de Vercel `pedernal-plataforma-hdn`; da login con vigencia de 90 días **solo** a `pedernal_plataforma_lectura` y a `pedernal_autenticacion_plataforma` —**nunca** a `pedernal_plataforma`, que sigue sin login: si lo tuviera, no se carga nada— e instala una clave de contexto propia de la consola; escribe sus variables en Vercel sin que nadie vea ningún valor; modos `ver` sin escribir y `aplicar` con su frase `CARGAR CONSOLA CLIENTE-HDN`; su única DDL es `ALTER ROLE … LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` sobre esos dos roles; sin `NEON_API_KEY` ni snapshot) y `cargar-materias-primas-de-cliente.yml` (**noveno, dueño, 16/12/2026, «si tiene mi mergea» y «cuando este verde mergees, asi puedo correr el CI»; DEC-CAT-068**: carga las materias primas del hotel con los casos de uso del catálogo y del stock (`crearProductoRapido` y `controlarArticulo`); mismo patrón que la carta: la cadena del dueño solo LEE la identidad y crea y borra el login efímero `carga_tmp_<hex>`, miembro de `pedernal_app`, que escribe solo por los casos de uso y a nombre de la persona del contexto; modos `ver` sin escribir y `aplicar` con su frase `CARGAR MATERIAS PRIMAS CLIENTE-HDN` + los 8 primeros dígitos del id de la empresa; solo agrega: lo ya cargado se saltea y un nombre repetido con otro id se rechaza sin escribir; sin `NEON_API_KEY` ni snapshot; sus cerraduras las fija `workflow-cargar-materias-primas-de-cliente.test.ts`) pueden usar `PEDERNAL_DB_DUENO_DIRECTA` de **un solo** ambiente:
```

## A-29. Ninguna sesión escribe en la base `production`

- Fecha: 14/12/2026 (octavo)
- Cita: «Si»
- Registro: DEC-CI-004
- Origen (CLAUDE.md, línea 95):

```text
  solo **inserciones** de ajustes, «la última decisión manda», reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `activar-modulos-de-cliente.yml` (que agrega módulos al plan y a la empresa del hotel y enciende perillas INTERRUPTOR con el login temporal del rol de plataforma: solo **inserciones** y solo con casos de uso de plataforma existentes; los módulos salen de una lista cerrada calculada del catálogo (los `disponible` no obligatorios) y las perillas son todas las INTERRUPTOR del catálogo menos una lista cerrada de excepciones en el código (hoy vacía; `facturar_antes_de_cobrar` entra por decisión del dueño, 10/12/2026), nunca los límites; modos `ver` sin escribir, `aplicar` y `desactivar` con módulos elegidos y `todo`, cada uno con su frase; con auditoría de plataforma y de la empresa) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) y `respaldar-cliente.yml` (**séptimo, dueño, 13/12/2026, «Si confirmo respaldar cliente»**: copia de seguridad a demanda, de SOLO LECTURA; abre una transacción `REPEATABLE READ READ ONLY`, exporta su foto con `pg_export_snapshot` y arma el manifiesto [filas y huella por tabla] DENTRO de esa misma transacción; `pg_dump` vuelca esa misma foto; una restauración de control en un `postgres:18` descartable del runner recalcula el manifiesto y lo compara, y si no coincide no cifra ni sube nada; cifra siempre con `gpg --symmetric AES256` antes de entregar la copia, por artefacto de la corrida y, opcional, a un bucket privado de Cloudflare R2; sin `NEON_API_KEY` ni `NEON_PROJECT_ID`: no crea, borra, resetea ni restaura ramas o snapshots) y `cargar-entorno-consola-de-cliente.yml` (**octavo, dueño, 14/12/2026, «Si»; DEC-CI-004**: pone en marcha la consola de plataforma del hotel en SOLO LECTURA, en `consola-hdn.pedernal.com.ar` y el proyecto de Vercel `pedernal-plataforma-hdn`; da login con vigencia de 90 días **solo** a `pedernal_plataforma_lectura` y a `pedernal_autenticacion_plataforma` —**nunca** a `pedernal_plataforma`, que sigue sin login: si lo tuviera, no se carga nada— e instala una clave de contexto propia de la consola; escribe sus variables en Vercel sin que nadie vea ningún valor; modos `ver` sin escribir y `aplicar` con su frase `CARGAR CONSOLA CLIENTE-HDN`; su única DDL es `ALTER ROLE … LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` sobre esos dos roles; sin `NEON_API_KEY` ni snapshot) y `cargar-materias-primas-de-cliente.yml` (**noveno, dueño, 16/12/2026, «si tiene mi mergea» y «cuando este verde mergees, asi puedo correr el CI»; DEC-CAT-068**: carga las materias primas del hotel con los casos de uso del catálogo y del stock (`crearProductoRapido` y `controlarArticulo`); mismo patrón que la carta: la cadena del dueño solo LEE la identidad y crea y borra el login efímero `carga_tmp_<hex>`, miembro de `pedernal_app`, que escribe solo por los casos de uso y a nombre de la persona del contexto; modos `ver` sin escribir y `aplicar` con su frase `CARGAR MATERIAS PRIMAS CLIENTE-HDN` + los 8 primeros dígitos del id de la empresa; solo agrega: lo ya cargado se saltea y un nombre repetido con otro id se rechaza sin escribir; sin `NEON_API_KEY` ni snapshot; sus cerraduras las fija `workflow-cargar-materias-primas-de-cliente.test.ts`) pueden usar `PEDERNAL_DB_DUENO_DIRECTA` de **un solo** ambiente:
```

## A-30. Ninguna sesión escribe en la base `production`

- Fecha: 16/12/2026 (noveno)
- Cita: «si tiene mi mergea»
- Origen (CLAUDE.md, línea 95):

```text
  solo **inserciones** de ajustes, «la última decisión manda», reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `activar-modulos-de-cliente.yml` (que agrega módulos al plan y a la empresa del hotel y enciende perillas INTERRUPTOR con el login temporal del rol de plataforma: solo **inserciones** y solo con casos de uso de plataforma existentes; los módulos salen de una lista cerrada calculada del catálogo (los `disponible` no obligatorios) y las perillas son todas las INTERRUPTOR del catálogo menos una lista cerrada de excepciones en el código (hoy vacía; `facturar_antes_de_cobrar` entra por decisión del dueño, 10/12/2026), nunca los límites; modos `ver` sin escribir, `aplicar` y `desactivar` con módulos elegidos y `todo`, cada uno con su frase; con auditoría de plataforma y de la empresa) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) y `respaldar-cliente.yml` (**séptimo, dueño, 13/12/2026, «Si confirmo respaldar cliente»**: copia de seguridad a demanda, de SOLO LECTURA; abre una transacción `REPEATABLE READ READ ONLY`, exporta su foto con `pg_export_snapshot` y arma el manifiesto [filas y huella por tabla] DENTRO de esa misma transacción; `pg_dump` vuelca esa misma foto; una restauración de control en un `postgres:18` descartable del runner recalcula el manifiesto y lo compara, y si no coincide no cifra ni sube nada; cifra siempre con `gpg --symmetric AES256` antes de entregar la copia, por artefacto de la corrida y, opcional, a un bucket privado de Cloudflare R2; sin `NEON_API_KEY` ni `NEON_PROJECT_ID`: no crea, borra, resetea ni restaura ramas o snapshots) y `cargar-entorno-consola-de-cliente.yml` (**octavo, dueño, 14/12/2026, «Si»; DEC-CI-004**: pone en marcha la consola de plataforma del hotel en SOLO LECTURA, en `consola-hdn.pedernal.com.ar` y el proyecto de Vercel `pedernal-plataforma-hdn`; da login con vigencia de 90 días **solo** a `pedernal_plataforma_lectura` y a `pedernal_autenticacion_plataforma` —**nunca** a `pedernal_plataforma`, que sigue sin login: si lo tuviera, no se carga nada— e instala una clave de contexto propia de la consola; escribe sus variables en Vercel sin que nadie vea ningún valor; modos `ver` sin escribir y `aplicar` con su frase `CARGAR CONSOLA CLIENTE-HDN`; su única DDL es `ALTER ROLE … LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` sobre esos dos roles; sin `NEON_API_KEY` ni snapshot) y `cargar-materias-primas-de-cliente.yml` (**noveno, dueño, 16/12/2026, «si tiene mi mergea» y «cuando este verde mergees, asi puedo correr el CI»; DEC-CAT-068**: carga las materias primas del hotel con los casos de uso del catálogo y del stock (`crearProductoRapido` y `controlarArticulo`); mismo patrón que la carta: la cadena del dueño solo LEE la identidad y crea y borra el login efímero `carga_tmp_<hex>`, miembro de `pedernal_app`, que escribe solo por los casos de uso y a nombre de la persona del contexto; modos `ver` sin escribir y `aplicar` con su frase `CARGAR MATERIAS PRIMAS CLIENTE-HDN` + los 8 primeros dígitos del id de la empresa; solo agrega: lo ya cargado se saltea y un nombre repetido con otro id se rechaza sin escribir; sin `NEON_API_KEY` ni snapshot; sus cerraduras las fija `workflow-cargar-materias-primas-de-cliente.test.ts`) pueden usar `PEDERNAL_DB_DUENO_DIRECTA` de **un solo** ambiente:
```

## A-31. Ninguna sesión escribe en la base `production`

- Fecha: 16/12/2026 (noveno)
- Cita: «cuando este verde mergees, asi puedo correr el CI»
- Origen (CLAUDE.md, línea 95):

```text
  solo **inserciones** de ajustes, «la última decisión manda», reversibles con otro ajuste; modo `ver` sin escribir y `aplicar` con su frase) y `activar-modulos-de-cliente.yml` (que agrega módulos al plan y a la empresa del hotel y enciende perillas INTERRUPTOR con el login temporal del rol de plataforma: solo **inserciones** y solo con casos de uso de plataforma existentes; los módulos salen de una lista cerrada calculada del catálogo (los `disponible` no obligatorios) y las perillas son todas las INTERRUPTOR del catálogo menos una lista cerrada de excepciones en el código (hoy vacía; `facturar_antes_de_cobrar` entra por decisión del dueño, 10/12/2026), nunca los límites; modos `ver` sin escribir, `aplicar` y `desactivar` con módulos elegidos y `todo`, cada uno con su frase; con auditoría de plataforma y de la empresa) y `cargar-carta-de-cliente.yml` (que carga la carta del hotel con los casos de uso del catálogo, modo `ver` sin escribir datos y `aplicar` con su frase; **la cadena del dueño solo LEE la identidad (empresa, marca, persona GERENTE o ADMINISTRADOR con usuario vinculado y la clave de contexto vigente) y crea y borra un login EFÍMERO `carga_tmp_<16 hex>`, miembro de `pedernal_app`**, sin permisos de más, que vence a los 30 minutos y se borra siempre al terminar; los datos de negocio los escribe ese login y solo a través de los casos de uso, firmando el contexto operativo de la persona, así que la auditoría queda a su nombre; no toca la clave de `pedernal_app`, ni crea roles permanentes, ni migra; solo agrega: lo ya cargado se saltea y lo que alguien cambió después no se pisa) y `respaldar-cliente.yml` (**séptimo, dueño, 13/12/2026, «Si confirmo respaldar cliente»**: copia de seguridad a demanda, de SOLO LECTURA; abre una transacción `REPEATABLE READ READ ONLY`, exporta su foto con `pg_export_snapshot` y arma el manifiesto [filas y huella por tabla] DENTRO de esa misma transacción; `pg_dump` vuelca esa misma foto; una restauración de control en un `postgres:18` descartable del runner recalcula el manifiesto y lo compara, y si no coincide no cifra ni sube nada; cifra siempre con `gpg --symmetric AES256` antes de entregar la copia, por artefacto de la corrida y, opcional, a un bucket privado de Cloudflare R2; sin `NEON_API_KEY` ni `NEON_PROJECT_ID`: no crea, borra, resetea ni restaura ramas o snapshots) y `cargar-entorno-consola-de-cliente.yml` (**octavo, dueño, 14/12/2026, «Si»; DEC-CI-004**: pone en marcha la consola de plataforma del hotel en SOLO LECTURA, en `consola-hdn.pedernal.com.ar` y el proyecto de Vercel `pedernal-plataforma-hdn`; da login con vigencia de 90 días **solo** a `pedernal_plataforma_lectura` y a `pedernal_autenticacion_plataforma` —**nunca** a `pedernal_plataforma`, que sigue sin login: si lo tuviera, no se carga nada— e instala una clave de contexto propia de la consola; escribe sus variables en Vercel sin que nadie vea ningún valor; modos `ver` sin escribir y `aplicar` con su frase `CARGAR CONSOLA CLIENTE-HDN`; su única DDL es `ALTER ROLE … LOGIN PASSWORD … VALID UNTIL …` y `ALTER ROLE … VALID UNTIL …` sobre esos dos roles; sin `NEON_API_KEY` ni snapshot) y `cargar-materias-primas-de-cliente.yml` (**noveno, dueño, 16/12/2026, «si tiene mi mergea» y «cuando este verde mergees, asi puedo correr el CI»; DEC-CAT-068**: carga las materias primas del hotel con los casos de uso del catálogo y del stock (`crearProductoRapido` y `controlarArticulo`); mismo patrón que la carta: la cadena del dueño solo LEE la identidad y crea y borra el login efímero `carga_tmp_<hex>`, miembro de `pedernal_app`, que escribe solo por los casos de uso y a nombre de la persona del contexto; modos `ver` sin escribir y `aplicar` con su frase `CARGAR MATERIAS PRIMAS CLIENTE-HDN` + los 8 primeros dígitos del id de la empresa; solo agrega: lo ya cargado se saltea y un nombre repetido con otro id se rechaza sin escribir; sin `NEON_API_KEY` ni snapshot; sus cerraduras las fija `workflow-cargar-materias-primas-de-cliente.test.ts`) pueden usar `PEDERNAL_DB_DUENO_DIRECTA` de **un solo** ambiente:
```

## A-32. Ninguna sesión escribe en la base `production`

- Fecha: 14/12/2026 (respaldo de produccion)
- Cita: «Si lo apruebo y mergear...»
- Registro: DEC-CI-003
- Origen (CLAUDE.md, línea 96):

```text
  `cliente-hdn`, la base del cliente dedicado Hoteles del Neuquen (`withered-mode-13099736`), **nunca** `flat-flower-36030007` ni `frosty-pond-14815728`. **Ampliación para el respaldo (dueño, 14/12/2026, «Si lo apruebo y mergear...»; DEC-CI-003):** `respaldar-cliente.yml`, y SOLO él, puede usar además la `PEDERNAL_DB_DUENO_DIRECTA` del Environment `produccion` (Pedernal, `frosty-pond-14815728`; el mismo de `migrar.yml`), con su frase `RESPALDAR PRODUCCION`, en SOLO LECTURA (contra el origen solo `SELECT`, `SHOW`, la transacción `READ ONLY` y `pg_dump`/`pg_dumpall --roles-only`, con `default_transaction_read_only=on`), sin `NEON_API_KEY` ni `NEON_PROJECT_ID` aunque ese Environment los tenga, cada ambiente bajo su propio prefijo en R2 y en el mismo grupo de concurrencia que `migrar.yml`; `probar-restauracion-de-cliente.yml` acepta `produccion` (frase `PROBAR RESTAURACION PRODUCCION`) sin cadena del dueño ni Neon, restaurando solo en el `postgres:18` descartable. Los otros ocho workflows de cliente (alta, desplegar, reemitir, ajustar perillas, activar módulos, cargar carta, cargar materias primas y cargar el entorno de la consola) siguen **nunca** con `flat-flower-36030007` ni `frosty-pond-14815728`. Previene: una copia de producción que escriba en el origen, que toque Neon, que pise o borre las copias del hotel, o que se sume `produccion` a un workflow que escribe. Chequeo: `workflow-respaldar-cliente.test.ts`, `workflow-probar-restauracion-de-cliente.test.ts` y `workflows-y-neon.test.ts`. Solo a mano, desde `main`, con su frase y **con la aprobación del dueño en cada
```

## A-33. Ninguna sesión escribe en la base `production`

- Fecha: sin fecha (aprobación del dueño en cada corrida)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 96):

```text
  `cliente-hdn`, la base del cliente dedicado Hoteles del Neuquen (`withered-mode-13099736`), **nunca** `flat-flower-36030007` ni `frosty-pond-14815728`. **Ampliación para el respaldo (dueño, 14/12/2026, «Si lo apruebo y mergear...»; DEC-CI-003):** `respaldar-cliente.yml`, y SOLO él, puede usar además la `PEDERNAL_DB_DUENO_DIRECTA` del Environment `produccion` (Pedernal, `frosty-pond-14815728`; el mismo de `migrar.yml`), con su frase `RESPALDAR PRODUCCION`, en SOLO LECTURA (contra el origen solo `SELECT`, `SHOW`, la transacción `READ ONLY` y `pg_dump`/`pg_dumpall --roles-only`, con `default_transaction_read_only=on`), sin `NEON_API_KEY` ni `NEON_PROJECT_ID` aunque ese Environment los tenga, cada ambiente bajo su propio prefijo en R2 y en el mismo grupo de concurrencia que `migrar.yml`; `probar-restauracion-de-cliente.yml` acepta `produccion` (frase `PROBAR RESTAURACION PRODUCCION`) sin cadena del dueño ni Neon, restaurando solo en el `postgres:18` descartable. Los otros ocho workflows de cliente (alta, desplegar, reemitir, ajustar perillas, activar módulos, cargar carta, cargar materias primas y cargar el entorno de la consola) siguen **nunca** con `flat-flower-36030007` ni `frosty-pond-14815728`. Previene: una copia de producción que escriba en el origen, que toque Neon, que pise o borre las copias del hotel, o que se sume `produccion` a un workflow que escribe. Chequeo: `workflow-respaldar-cliente.test.ts`, `workflow-probar-restauracion-de-cliente.test.ts` y `workflows-y-neon.test.ts`. Solo a mano, desde `main`, con su frase y **con la aprobación del dueño en cada
```

## A-34. Ninguna sesión escribe en la base `production`

- Fecha: sin fecha (un cliente nuevo se pide al dueño)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 99):

```text
  ninguno más; la prueba fija además que son exactamente nueve; `workflow-activar-modulos-de-cliente.test.ts` fija las cerraduras del sexto, con una violación inyectada por cada una; `workflow-cargar-carta-de-cliente.test.ts` fija las cerraduras del quinto, con una violación inyectada por cada una, y `rol-efimero-de-carga.test.ts` la lista exacta de DDL: solo `CREATE ROLE` y `DROP ROLE` de un rol `carga_tmp_<hex>` miembro de `pedernal_app`, sin superusuario, `BYPASSRLS` ni crear roles, y ninguna otra DDL; la firma con ese login la acota `FORMA_DEL_ROL_DE_CARGA` en `contexto-firmado.ts`) y `workflow-alta-y-despliegue-de-cliente.test.ts` fija sus cerraduras. `workflow-respaldar-cliente.test.ts` fija las cerraduras del séptimo (solo lectura, sin `NEON_API_KEY`, mismo grupo de concurrencia que `migrar.yml`, secretos de R2 y la frase sin imprimir), con una violación inyectada por cada una. `workflow-cargar-entorno-consola-de-cliente.test.ts` fija las del octavo (cliente de la lista cerrada, modos y frase, Environment del cliente, secretos de lista exacta y solo por `env:`, base al día, candado de host, los dos únicos roles con login y la DDL exacta), con una violación inyectada por cada una. Previene: abrir el rol que escribe en la base del hotel por la puerta de una consola de solo lectura, o una consola colgada del dominio del cliente. Un cliente nuevo con base propia no hereda esta excepción: se pide al dueño.
```

## A-35. Todo nace cerrado (denegar por defecto)

- Fecha: 2026-11-06
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 110):

```text
  (`set-cookie.ts`, `saneamiento.ts` de ARCA) están eximidos con lista exacta y cuenta exacta en la prueba (dueño, 2026-11-06, pregunta directa al orquestador; constancia en
```

## A-36. Todo nace cerrado (denegar por defecto)

- Fecha: sin fecha (archivo nuevo eximido requiere aprobación)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 111):

```text
  `11-especificaciones/decisiones-del-dueno-2026-11.md` del repo de docs; un archivo nuevo en esa categoría requiere aprobación del dueño).
```

## A-37. Alcanzabilidad de pantallas

- Fecha: 27/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 112):

```text
- **Alcanzabilidad de pantallas (dueño, 27/11/2026, reglas de pantallas, regla a).** Toda página de `apps/web` y `apps/plataforma` tiene una fila de menú o un enlace (`href`, `redirect` de otra página, ruta armada por un helper) desde otro archivo, o figura en
```

## A-38. Ficha obligatoria por página

- Fecha: fila 174
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 116):

```text
- **Ficha obligatoria por página (dueño, fila 174; reglas de pantallas, regla c).** Toda página de `apps/web` y `apps/plataforma` figura en los `archivos` de una ficha (`FICHA_DE_…` de `src/capacidades/pantallas/ficha-de-*.ts`), o en
```

## A-39. Un recorrido por pantalla con funciones

- Fecha: 27/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 120):

```text
- **Un recorrido por pantalla con funciones (dueño, 27/11/2026, reglas de pantallas, regla d: «hecho»).** Toda página a la que apunta una función `CON_PANTALLA` de `arquitectura/pantallas/funciones.json` la visita un recorrido real
```

## A-40. Sin dato registrado no hay campo

- Fecha: 2026-11-05
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 123):

```text
- **Sin dato registrado no hay campo (dueño, 2026-11-05).** Todo campo de entrada de `apps/web` y `apps/plataforma` es un componente de
```

## A-41. Registro de funciones

- Fecha: 27/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 131):

```text
- **Registro de funciones (dueño, 27/11/2026, reglas de pantallas, regla b).** Todo caso de uso o consulta declarado (cada constante exportada `DECLARACIONES…` de `src/`) figura en `arquitectura/pantallas/funciones.json` como `CON_PANTALLA`
```

## A-42. Decisiones por familia

- Fecha: 25/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 136):

```text
- **Decisiones por familia (dueño, 25/11/2026).** Toda decisión NUEVA del registro (`arquitectura/decisiones/registro/`) lleva el código de su familia: `DEC-<FAM>-<NNN>` (p. ej. `DEC-SAL-001`),
```

## A-43. Cuota de decisiones por PR

- Fecha: 2026-11-11
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 142):

```text
- **Cuota de decisiones por PR (dueño, 2026-11-11).** Un PR agrega como máximo 5 decisiones de negocio (`DINERO`, `PERMISOS`, `COMERCIAL`) y 10
```

## A-44. Cuota de decisiones por PR

- Fecha: sin fecha (excepción de la cuota)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 144):

```text
  Si se pasa: preguntar al dueño antes de construir, reusar una decisión existente o pedir su excepción (id, fecha y fuente en `excepciones`). Previene:
```

## A-45. Interfaz sobria

- Fecha: 2026-10-30
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 146):

```text
- **Interfaz sobria (dueño, 2026-10-30).** No agregues textos, etiquetas, avisos ni ayudas visuales por iniciativa propia: usá primero textos ya
```

## A-46. UUID v7 en tablas nuevas, nunca retroactivo

- Fecha: 13/12/2026
- Cita: «Si vamos con esas dos cosas, uuidv7 y lo del object.keys»
- Registro: DEC-CI-002
- Origen (CLAUDE.md, línea 152):

```text
- **UUID v7 en tablas nuevas, nunca retroactivo (dueño, 13/12/2026, «Si vamos con esas dos cosas, uuidv7 y lo del object.keys»).** Desde la migración 0180
```

## A-47. UUID v7 en tablas nuevas, nunca retroactivo

- Fecha: sin fecha (un barrido futuro pide cita propia)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 157):

```text
  barrido de ese tipo, es una decisión y un chequeo aparte, con su propia cita del dueño, no una lectura implícita de esta regla. Motivo real (no es por la
```

## A-48. Cómo trabajan los agentes: no suponer y alcance cerrado

- Fecha: 2026-10-28
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 169):

```text
Decisión del dueño, 2026-10-28. Previene que se construya algo que nadie pidió o que se decida en su nombre. Caso real: un proyecto
```

## A-49. No supongas

- Fecha: sin fecha
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 174):

```text
  que se las traduce al dueño. Frená esa parte y seguí solo con lo que no depende de la respuesta.
```

## A-50. Negocio vs aplicación

- Fecha: 2026-11-25
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 178):

```text
- **Negocio vs aplicación (dueño, 2026-11-25).** Antes de preguntar al dueño, clasificá: ¿es del NEGOCIO (política de operación que se ve en el momento: cómo se salda un saldo a favor, qué impresora usa, cuándo cambia el emisor fiscal, cuántos mozos) o de la APLICACIÓN (qué se construye, modelo de datos, dinero que la app impone, permisos, textos al cliente)? Solo se pregunta lo segundo; lo primero se DISEÑA FLEXIBLE (soporta las variantes razonables, manual con registro o configurable) y se documenta. Previene: frenar al dueño con preguntas de negocio y construir políticas rígidas que el negocio no pidió. Sin chequeo mecánico: es regla de proceso (caso real: 25/11/2026, nota de crédito después del pago y emisor fiscal).
```

## A-51. Una regla, un lugar

- Fecha: sin fecha («dueño» aquí es el dueño de una regla en el código, no la persona)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 181):

```text
- **Una regla, un lugar.** Antes de crear una función, una regla o una constante, buscá si ya tiene dueño (registro de contratos,
```

## A-52. Una regla, un lugar

- Fecha: 14/11/2026
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 190):

```text
  Los límites de dividir la cuenta (10 por ítems, 12 por porcentaje; dueño, 14/11/2026) viven en `src/primitivas/cuentas/limites-de-division.ts`; escribir su número a mano junto a «parte» o «cuenta» falla en
```

## A-53. Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados

- Fecha: sin fecha
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 192):

```text
- **Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados.** Todo texto que ve el cliente se declara en
```

## A-54. Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados

- Fecha: 15/11 (fila 173 textos, fila 174 pantallas)
- Cita: sin cita textual
- Registro: DEC-0467
- Origen (CLAUDE.md, línea 195):

```text
  aceptable:** (a) una fila del dueño citada en un DEC; (b) por delegación del 15/11 (`decisiones-del-dueno-2026-11.md`, fila 173 para textos y
```

## A-55. Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados

- Fecha: sin fecha (qué se lleva al dueño)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 197):

```text
  en un DEC con `quien: "padre"` y esa fila en `donde`. El orquestador lleva al dueño lo que cambie dinero, permisos, un texto fiscal o legal,
```

## A-56. Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados

- Fecha: sin fecha
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 205):

```text
  con vencimiento y presupuesto por archivo que solo baja; esta regla se actualiza entonces. Previene: palabras duplicadas o sin dueño (61 textos
```

## A-57. Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados

- Fecha: sin fecha
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 208):

```text
consume | Fuente | ¿Cambia dinero, permisos, fiscal o una decisión previa?` (la última columna decide si lo acepta el orquestador o va al dueño).
```

## A-58. Infraestructura: Vercel

- Fecha: sin fecha (primer despliegue)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 232):

```text
  deshabilitado (`git.deploymentEnabled: false`) hasta que el dueño apruebe el primer despliegue: una prueba
```

## A-59. Infraestructura: Vercel

- Fecha: sin fecha (aprobación de migraciones)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 234):

```text
  nunca migra: las migraciones las aplica el workflow manual `migrar.yml`, con la aprobación del dueño. La guía de
```

## A-60. Infraestructura: Neon producción

- Fecha: sin fecha (protección de la rama)
- Cita: sin cita textual
- Origen (CLAUDE.md, línea 236):

```text
- Neon: **producción** = proyecto `frosty-pond-14815728` (organización `Pedernal`), rama `production` (hoy NO protegida: la protección exige un plan pago de Neon; el dueño la activará al pasar a Launch, antes del primer cliente real; mientras tanto la cerradura es el workflow `migrar.yml`, que solo lista y crea ramas, y la prueba `test/arquitectura/workflows-y-neon.test.ts`; al pasar a un plan pago: proteger la rama `production`), región `aws-sa-east-1`, Postgres 18.
```

## Autorizaciones posteriores a la extracción

## A-61. Producción: `cargar-entorno.yml` como excepción

- Fecha: 22/12/2026
- Cita: «sí, autorizo con esas condiciones y sin cliente-hdn» (chat del orquestador, transmitida por el orquestador)
- Cita: «Autorizo asentarla» (chat de la sesión que la asentó)
- Registro: DEC-CI-012
- Pregunta respondida con «Autorizo asentarla»:

```text
Si confirmás, voy a asentar en el PR que "Cargar entorno" puede escribir en la producción de Pedernal con estas condiciones:
- Solo a mano, desde `main`, con la frase `CARGAR PRODUCCION` y tu aprobación en cada corrida.
- No es vía de migraciones y no toca ramas ni copias de Neon.
- Las migraciones pendientes solo lo cortan si marcás "dar login a los roles". Con esa casilla además cambia contraseñas y borra de Vercel las variables que la aplicación prohíbe.
- La base del hotel (`cliente-hdn`) queda afuera.
¿Autorizás que lo asiente así en el PR #1087?
```

## Cobertura

Cada viñeta de CLAUDE.md que menciona al dueño, con sus entradas.

| Viñeta (línea)                                                                                 | Líneas con la mención   | Entradas                                                                                             |
| ---------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------- |
| Encabezado del archivo (idioma y rol del dueño) (3)                                            | 3                       | A-01                                                                                                 |
| Antes de entregar, solo comprobaciones rápidas locales (`previo`) (8)                          | 14, 17, 21              | A-02, A-03, A-04, A-05                                                                               |
| CI liviano RETIRADO (29)                                                                       | 29                      | A-06                                                                                                 |
| Parar la línea (34)                                                                            | 34, 40                  | A-07, A-08                                                                                           |
| Borradores, compatibilidad con `main` y reintento del CI (41)                                  | 41, 43                  | A-09, A-10                                                                                           |
| Pruebas sin azar (46)                                                                          | 46                      | A-11                                                                                                 |
| Topes de tiempo de las pruebas que recorren archivos (49)                                      | 49                      | A-12                                                                                                 |
| Datos con lectores medidos en el plan de la mutación (52)                                      | 52                      | A-13                                                                                                 |
| Reintentos de la infraestructura del CI (57)                                                   | 57                      | A-14                                                                                                 |
| Relajaciones de pruebas (59)                                                                   | 59                      | A-15                                                                                                 |
| Mutación por nivel (64)                                                                        | 64                      | A-16                                                                                                 |
| Variables de entorno y secretos: nunca se escriben valores acá (74)                            | 74                      | A-17                                                                                                 |
| Ninguna sesión escribe en la base `production` (82)                                            | 82, 85, 92, 95, 96, 99  | A-18, A-19, A-20, A-21, A-22, A-23, A-24, A-25, A-26, A-27, A-28, A-29, A-30, A-31, A-32, A-33, A-34 |
| Todo nace cerrado (denegar por defecto) (100)                                                  | 110, 111                | A-35, A-36                                                                                           |
| Alcanzabilidad de pantallas (112)                                                              | 112                     | A-37                                                                                                 |
| Ficha obligatoria por página (116)                                                             | 116                     | A-38                                                                                                 |
| Un recorrido por pantalla con funciones (120)                                                  | 120                     | A-39                                                                                                 |
| Sin dato registrado no hay campo (123)                                                         | 123                     | A-40                                                                                                 |
| Registro de funciones (131)                                                                    | 131                     | A-41                                                                                                 |
| Decisiones por familia (136)                                                                   | 136                     | A-42                                                                                                 |
| Cuota de decisiones por PR (142)                                                               | 142, 144                | A-43, A-44                                                                                           |
| Interfaz sobria (146)                                                                          | 146                     | A-45                                                                                                 |
| UUID v7 en tablas nuevas, nunca retroactivo (152)                                              | 152, 157                | A-46, A-47                                                                                           |
| Cómo trabajan los agentes: no suponer y alcance cerrado (169)                                  | 169                     | A-48                                                                                                 |
| No supongas (173)                                                                              | 174                     | A-49                                                                                                 |
| Negocio vs aplicación (178)                                                                    | 178                     | A-50                                                                                                 |
| Una regla, un lugar (181)                                                                      | 181, 190                | A-51, A-52                                                                                           |
| Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados (192) | 192, 195, 197, 205, 208 | A-53, A-54, A-55, A-56, A-57                                                                         |
| Infraestructura: Vercel (232)                                                                  | 232, 234                | A-58, A-59                                                                                           |
| Infraestructura: Neon producción (236)                                                         | 236                     | A-60                                                                                                 |

## A-62. Textos de la pantalla «Tarifas»

- Fecha: 23/12/2026
- Cita: «Los textos estan bien, son lo más claro y generico...»
- Origen: chat del orquestador, tras ver la maqueta completa de «Tarifas» (DEC-RES-077).

## A-63. Cortesías con motivo, registro y reporte

- Fecha: 22/12/2026
- Cita: «A. Con motivo obligatorio y registro de quién y cuándo.» y «058 sí, con dos cambios»
- Origen: transmitidas por el orquestador; asentadas en DEC-RES-058 y DEC-RES-065 (el reporte lo ven gerente y administrador, delegable).

## A-64. Tickets en las facturas cargadas y campo «Cliente»

- Fecha: 23/12/2026
- Cita: «1 A» y «Sí, construilo ahora»
- Origen: transmitidas por el orquestador; la pregunta de los tickets sin facturar y sus condiciones, y el campo «Cliente» en «Cargar comprobante» y al corregir (DEC-VEN-131).

## A-65. Hoja de decisiones del 23/12: diez puntos y el criterio de mensajes con el cliente adelante

- Fecha: 23/12/2026
- Fecha en hora de Argentina.
- Cita: «1 B, 2 sí, 3 sí, 4 sí a las cuatro, 5 sí, 6 A, 7 no ahora, 8 después de B1, 9 quiero verlo antes, 10 criterio adoptado.»
- Condiciones, tal como las dijo (el punto 8 no trajo ninguna):
  - Punto 1: «CBU, alias, banco, tipo de cuenta, titular, firmante e imagen de la firma son solo del gerente. Lo demás de la plantilla es delegable. Cada cambio registra quién, cuándo, valor anterior y nuevo.»
  - Punto 2: «solo los nombres de lo que figura en esa estadía, nunca el catálogo.»
  - Punto 3: «al guardar la tarifa, avisar qué sucursales y tipos de habitación quedaron sin precio. En recepción se ve «sin tarifa», nunca $0, y quién puede pactar el precio a mano.»
  - Punto 4: «devolver exige motivo y nunca supera lo que queda del ingreso, garantizado por la base de datos ante doble clic o dos usuarios. El permiso es delegable. Si ese ingreso ya se facturó, rige lo de siempre: nota de crédito, salvo permiso explícito con motivo. Si la caja del ingreso ya cerró, la pantalla explica cómo se resuelve.»
  - Punto 5: ««Agregar mesa» vale si es la pantalla de configuración. Si es la que usa el mozo durante el servicio, avisame antes…»
  - Punto 6: «el aviso también cuenta los cambios en los nombres y se ve antes de salir.»
  - Punto 7: «no se construye ahora, pero queda como requisito antes de que un cliente real cargue facturas de compra.»
  - Punto 9: «sacar «Cargalos en partes» de este mensaje: era para el tope de 5.000 precios… No construyas nada todavía.»
  - Punto 10: «seguir así como criterio adoptado. Se revisa si el contador prefiere otro plazo.»
- Criterio general: «en toda pantalla que se usa con el cliente adelante, ningún mensaje deja sin salida. Dice qué pasa, qué puede hacer esa persona y, si no puede, quién lo resuelve.» (DEC-PAN-138).
- Origen: el dueño lo escribió en el chat del orquestador, que lo transmitió. No es un «mergeá» ni autoriza migrar.

## A-66. Hoja 4: permisos, anular y devolver, cierre del día y salón

- Fecha: 23/12/2026
- Fecha en hora de Argentina.
- Cita: «B1 A, B2 B sin la excepción, B3 B, B4 A, B5 A, B6 A.»
- Condiciones y textos:
  - B1, tal como la dijo: «Texto: «No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «{nombre del permiso}».» El motivo se lee en pantalla sin tocar nada, también en celular. El servidor sigue controlando el permiso.»
  - B1, alcance según el orquestador: rige donde un rechazo de permiso se muestra con el cliente adelante (Caja, Ventas, Salón, Reservas), igual que DEC-PAN-138. Que todo rechazo del servidor nombre el permiso es deuda diferida: un PR de unos 200 archivos, después de llegar a main.
  - B2, tal como la dijo: «Sin excepción por «error de carga»: - Anular un ingreso en efectivo pide siempre el permiso de devolver, que es delegable, con motivo. - Anular es solo «el dinero nunca entró o fue un error de registro». Si se le entrega plata al cliente, es una devolución. Que la pantalla lo diga. - Quien no tiene el permiso puede cargar igual el ingreso correcto y seguir atendiendo. El equivocado lo anula alguien con permiso antes de cerrar la caja. - Un ingreso no se puede anular y devolver a la vez, ni dos veces, garantizado por la base de datos. - Un ingreso ya aplicado (seña, factura o saldo a favor) no se anula sin deshacer antes la aplicación. - Decime si el mismo hueco existe al anular una venta cobrada en efectivo. Si existe, va la misma» (lo recibido se corta acá; falta el final de la frase).
  - B3, texto elegido: «Falta reconocer. Tocá «Reconocer» en cada punto y volvé a cerrar el día.»
  - B4, resumen del orquestador: se pueden agregar productos a cada cuenta hija de una mesa dividida; rehacer la división, no.
  - B5, texto elegido: «Enviá el pedido a la cocina para poder cobrar.»
  - B6, resumen del orquestador: la cuenta previa para dejar en la mesa no se construye ahora; es requisito antes del primer cliente de restaurante.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió. No es un «mergeá» ni autoriza migrar.

## A-67. Hoja 5, parte 3: salida con saldo, precio sin tarifa, precio después de la salida y regla para encender Reservas

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «PARTE 3: 1 A, 2 A, 3 A, 4 A, 5 A, 6 sí con cambios.»
- Condiciones y textos, tal como los dijo:
  - Punto 3 (salida con saldo): «El aviso muestra el importe pendiente. Cuando exista el cobro, la primera opción es cobrar.» «"Sin precio" lleva otro aviso: no es saldo $0, falta definir el precio.» «Queda registrado quién confirmó la salida, cuándo y con cuánto saldo.» «La deuda no desaparece: pasa a la cuenta corriente solo si el cliente está identificado y habilitado. Si no, queda pendiente en la estadía y se puede cobrar después.» «Una lista muestra las salidas con saldo o sin precio.» «El saldo lo calcula el servidor al confirmar. Si cambió mientras tanto, se vuelve a avisar.»
  - Punto 4 (precio a mano sin tarifa): «La reserva se guarda igual "Sin precio" y recepción sigue atendiendo. Quien puede pactar ve la lista de las que faltan, para resolverlas antes de la salida.» Texto: «No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «{nombre del permiso}».», visible sin tocar nada, también en celular.
  - Punto 5 (poner precio después de la salida): «Cambiar el precio y emitir el comprobante a la vez no puede pasar: lo garantiza la base de datos.» «Queda el valor anterior y el nuevo. No se toca ninguna caja cerrada.» «Si el precio nuevo es menor que lo ya cobrado, la diferencia queda a la vista para devolver o, con cliente identificado, como saldo a favor.» «Llevarlo a $0 no va por acá: es una cortesía.» Solo gerente o administrador (delegable), con motivo y registro, y solo si todavía no se emitió comprobante; si ya se emitió rige la nota de crédito.
  - Supuestos: «Sin precio» reemplaza a «sin tarifa»; el aviso al guardar una tarifa lista todo lo que queda sin precio en el grupo; «Poner precio» la construye Reservas con su texto de «quién puede pactar»; el tope de 5.000 lo trata Tarifas.
  - Regla para Reservas: «No se enciende para un cliente real hasta que un recepcionista sin permisos de gerente complete un check-out entero: cuenta de la estadía, consumos a la habitación, cobro del alojamiento y salida. También tiene que estar "Poner precio". Usuario 0 repite la prueba al final.»
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió. No es un «mergeá» ni autoriza migrar.

## A-68. IVA de la factura de compra, corregir el costo y cuenta previa de mesas

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «PARTE 2: 1 A pero no ahora, 2 sí con cambios en d, e y f.» (el punto 2, textos de rechazo de «Devolver» un ingreso, lo asienta Caja; acá van los puntos 1 y 3 y el B6 de la hoja 4).
- Condiciones y textos, tal como se transmitieron:
  - IVA de la factura de compra: «1. A, como requisito antes de que un cliente real cargue facturas de compra. No construir nada ahora. Condiciones para cuando se haga:» «Se guarda siempre el IVA impreso, y la deuda es el total del papel.» «Si el impreso se aparta del calculado más que la tolerancia, avisa y pide motivo, para atajar errores de tipeo. No deja sin salida.» «El reparto entre sucursales sigue la regla del mayor resto.» «Mientras tanto, solo el camino 1. Nunca retocar el neto ni cargar IVA como "Otro tributo".»
  - Corregir el costo: «3. De acuerdo. Confirma que "Corregir el costo" sigue siendo requisito antes del primer cliente real.»
  - Cuenta previa de mesas (B6 de la hoja 4): «B6 A» y «HDN tiene platos cargados».
  - Consulta pendiente al contador, anotada por el orquestador: art. 12 de la ley de IVA (crédito limitado al neto por alícuota): si el IVA impreso es mayor, ¿el excedente se registra como IVA no computable?; ¿y si es menor?
- Respuesta del dueño a la consulta del IVA impreso: **respuesta provisoria, sujeta al contador. No construir todavía.** Literal:

  > 1. Impreso mayor que el calculado: Se guardan tres importes: IVA impreso, crédito computable (tope: neto por alícuota) y excedente no computable. En el ejemplo: 21.002,50 / 21.000,00 / 2,50. El excedente es costo o gasto, nunca "Otro tributo". La deuda es el total del papel. Libro IVA: "Impuesto Liquidado" = IVA impreso. "Crédito Fiscal Computable" queda abierto: la especificación de ARCA exige que sea idéntico al impreso si no hay prorrateo, y el art. 12 pone un tope. Lo define el contador. 2. Impreso menor: se computa solo lo impreso, nunca el calculado. 3. Tolerancia, criterio interno: por alícuota, $1 o 0,01 % del IVA calculado, lo que sea mayor. Es configurable. Dentro de ella no se pide motivo, pero se guarda igual el impreso. Fuera de ella, avisa "Revisá el neto, la alícuota y el IVA" y deja seguir con motivo. 4. Sucursales: neto, IVA computable y no computable se reparten con el mismo porcentaje y la regla del mayor resto. La suma da exactamente el papel. En el Libro IVA la factura figura una sola vez.

- Notas del orquestador: SUPUESTO vigente (el dueño indicó que su respuesta alcanza: es un sistema de gestión, no contable): el sistema guarda los tres importes (impreso, computable con tope neto por alícuota y excedente no computable) y el Libro IVA usa el computable; si el contador pide otra regla, se cambia sin tocar los datos guardados. El texto «Revisá el neto, la alícuota y el IVA» NO está aprobado para usar: es un texto propuesto sin usar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió. No es un «mergeá» ni autoriza migrar.

## A-69. Hoja 8: cargar consumos a la habitación, factura de la estadía, ficha del huésped y cuenta sin consumo

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «1 A, 2 A, 3 A y permisos A, 4 A, 5 A, 6 A.»
- Condiciones y textos, tal como se transmitieron (lo que va entre «» es del dueño; el resto, resumen del orquestador):
  - General, cargar a la habitación: «Solo a una estadía con entrada registrada y sin salida. El mozo ve habitación y titular antes de confirmar. Si la salida se registra al mismo tiempo, pasa una sola cosa primero: o el consumo entra en el saldo, o se rechaza con «La habitación {número} ya registró la salida. Cobrá este consumo en el momento.» Lo garantiza la base de datos. Un doble clic no carga dos veces. Un ticket cargado a la habitación no se puede cobrar también en la caja del bar. No cuenta como dinero en la caja del bar. Entra a caja cuando se cobra la estadía. Si el huésped cambia de habitación, los consumos siguen a la estadía.»
  - Punto 1: «La firma es respaldo, no requisito: si falla la impresora, el consumo se carga igual.»
  - Punto 2: «Sin tope, pero con un «sí o no» por estadía: «Permite cargar consumos a la habitación». Viene en sí. Sirve cuando paga una agencia o empresa, o cuando el huésped no deja garantía. Si está en no, el mozo ve que se cobra en el momento.»
  - Punto 3 (A y permisos A: «Cargar consumos a la habitación» para recepción u operador, gerente y administrador, y «Ajustar la cuenta de la estadía» para gerente y administrador, delegables): «Si la estadía o el ticket ya se facturó, el ajuste a favor va con su nota de crédito. Sin ella no se completa, salvo permiso explícito con motivo, como definí el 17/12. El ajuste señala qué consumo corrige y nunca supera lo que queda de ese consumo, tampoco con dos usuarios a la vez. El informe de ventas del bar muestra el ajuste, para no contar una venta que no fue. El consumo era de otra mesa: la pantalla recuerda cargarlo donde corresponde. El stock no se descuenta dos veces. Antes de la salida, anular el ticket pide motivo y queda registrado quién lo hizo.»
  - Punto 4: «Una sola factura como valor de fábrica por empresa, con estas salidas: en cada estadía se puede separar: alojamiento a un responsable y consumos a otro. Turista extranjero con factura T: el alojamiento y el desayuno van con reintegro. Los consumos van aparte o como excedente sin reintegro, según lo que confirme el contador. Cada ticket está en una sola factura vigente, garantizado por la base de datos. Si la factura se anula, el ticket vuelve a quedar pendiente. «No aparece como pendiente por separado» no puede ocultarlo: figura dentro de la estadía pendiente de facturar.»
  - Punto 5: «La ficha se busca y se crea al registrar la entrada o al recibir el primer pago, no con cada reserva. Así no quedan fichas de quienes no vinieron. Se busca por tipo y número de documento, y país si es pasaporte, siempre dentro de la misma empresa. Dos personas a la vez no pueden crear la misma ficha dos veces. Si ya existe, se propone y no se pisan sus datos sin confirmar. Quien paga puede no ser el huésped: se puede elegir una empresa o agencia. Un huésped sin documento no queda trabado: rige lo de QH-12. Crear la ficha no habilita cuenta corriente.»
  - Punto 6, resumen del orquestador: «Cerrar cuenta sin consumo» con el permiso nuevo (salon.cerrar_sin_consumo, gerente y administrador) y los cuatro textos de la hoja: botón «Cerrar cuenta sin consumo»; aviso «Se anulan los platos de esta cuenta y no se cobra nada.»; «Motivo»; confirmar «Cerrar sin cobrar». Del dueño: «Se rechaza también si la cuenta tiene un cobro parcial. Primero se devuelve. Si alguien agrega un plato o cobra mientras se cierra, pasa una sola acción. El stock se trata igual que al anular un plato hoy. El mensaje del último plato agrega la salida: «Si no hay nada para cobrar, pedile a alguien con el permiso «Cerrar cuenta sin consumo».» Un reporte muestra las cuentas cerradas sin consumo por usuario y día, igual que las cortesías.»
  - Plato compartido: «La advertencia del plato compartido: de acuerdo con ese texto.» El texto: «Esta parte queda sin cobrar: no la paga ninguna cuenta.»
- Alcance, anotado por el orquestador: la línea «Hoy en el hotel los consumos se anotan así: [COMPLETAR]» quedó sin completar; no es una decisión.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió. No es un «mergeá» ni autoriza migrar.

## A-70. Hoja 9: «Poner precio», Caja, gasto repartido, plantilla de presupuestos y salida con datos sin guardar

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «1 ok, 2 A, 3 otro texto, 4 A, 5 ok, 6 ok, 7 A, 8 ver abajo, 9 A, 10 A, 11 A, 12 A con una condición, 13 B, 14 sí y nombre A, 15 con confirmación, 16 PR aparte, 17 sí, 18 bajarlo a secundario, 19: 1 y 2 como están, cambiar el 3.»
- Condiciones y textos, tal como los dijo:
  - «3. Texto: «No hay una tarifa que sirva para estas noches. Pedile a alguien con el permiso «Crear tarifas» que la cargue.» Si la persona puede ajustar el precio, se agrega: «También podés escribir el precio a mano.»»
  - «4. Además, antes de guardar se ve el reparto: cantidad de noches, importe de cada una y total. Si las noches sin precio cambiaron mientras tanto, se avisa y no se guarda.»
  - «7. Quien no tiene el permiso de cortesía ve el texto de la 2, con el nombre de ese permiso.»
  - «8. Primero aclarame a qué se refiere: - Si es el renglón del desayuno dentro de una noche con precio: mostrar «Desayuno incluido» en ese renglón. - Si es la noche entera en $ 0: no puede existir por un desayuno incluido. Solo vale como cortesía, con permiso y motivo, o como promoción identificada. Decime cuántas hay, sin tocarlas.»
  - «12. Condición: que el permiso de anular pagos de Compras sea de fábrica solo de gerente y administrador. Si lo tiene el empleado, va la B. En los dos casos pide motivo, queda registrado y no se puede anular dos veces.»
  - «13. La regla sigue por ahora. Texto: «La diferencia es de $ {importe} y no se reparte entre sucursales. Revisá renglones, percepciones o el total. Si el papel está así, cargala a una sola sucursal, con motivo.» Es provisorio hasta que exista el campo de IVA impreso.»
  - «14. El cargo también es solo del gerente, porque se imprime junto a la firma. Entonces ese permiso deja de ser delegable. Si hay otros datos de la plantilla que sí se delegan, van con otro permiso. Decime si alguien ya lo tiene delegado antes de cambiarlo.»
  - «15. Confirmar, porque solo es reversible si la persona conserva el archivo. Texto: «¿Quitar este archivo del presupuesto?» El archivo no se borra: queda guardado, con quién lo quitó y cuándo.»
  - «17. Si quien mira no puede firmar, no queda ningún botón lleno. «Anular» sigue pidiendo confirmación.»
  - «18. Sigue pidiendo confirmación.»
  - «19. El punto 3 cambia: si hay datos sin guardar, avisa antes de salir, también con el botón «atrás» del navegador o del celular. Empezar por los formularios de dinero, reservas y compras. El punto 1 queda así por ahora; anotá como mejora conservar los filtros.»
- Cierre del dueño: «Esto habilita a seguir con #1309, pero NO es ningún «mergeá» ni autoriza migrar.»
- Anotaciones del orquestador (no son palabras del dueño):
  - El punto 8 queda abierto: no se asienta una decisión sobre «Desayuno incluido».
  - Sobre la condición del 12: verificó que de fábrica el permiso es solo de ADMINISTRADOR y GERENTE; va la A.
  - El nombre del permiso del punto 14 es «Cambiar los datos de cobro y de firma de presupuestos» y reemplaza lo anterior sobre que el cargo era delegable.
- Enunciados de los puntos (resumen del orquestador, no es cita del dueño):
  - 1: textos fijos «Poner precio», «A mano», «Total parcial».
  - 2: sin permiso se reusa «No tenés permiso para hacer esto. Pedíselo a alguien con el permiso «{permiso}».»
  - 5: el precio a mano se carga como concepto «alojamiento» (supuesto).
  - 6: la noche entera en $ 0 se muestra «$ 0,00 · Cortesía».
  - Los puntos 1 a 7 («Poner precio») los asienta Reservas en DEC-RES-099 y DEC-RES-100 (#1309).
  - 10: franja «Mesas con cuenta abierta» del Cierre del día, con el texto «Hay mesas abiertas. Avisale a quien atiende el salón para que las cobre o las libere.» (DEC-CAJ-148; la sigue Caja).
  - 11: el enlace del cobro abre la ficha del ticket.
  - 12: A, el permiso de anular pagos de Compras queda como está.
  - 16: el control vacío con archivo cargado va en un PR aparte de Presupuestos.
  - 18: el botón «Desactivar» de la ficha de usuario baja a secundario y sigue con confirmación (DEC-PAN-140).
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-71. Plantilla de presupuestos: el permiso de configurar el documento vuelve a solo gerente

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «Plantilla de presupuesto B»
- Anotaciones del orquestador (no son palabras del dueño):
  - La pregunta fue si `presupuestos.configurar_documento`, que queda sin ningún dato delegable al pasar el cargo y el titular a solo gerente, se deja delegable solo para ver (A) o vuelve a solo gerente (B).
  - Alcance: `configurar_documento` vuelve a solo gerente; lo construye Presupuestos en 0252 (DEC-VEN-140).
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-72. Hoja 10: desayuno incluido, alta rápida, ficha del huésped, datos sin guardar, ajustar imputación y archivo del presupuesto

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «1 A, 2 A, 3 A, 4 A (textos) y A (iPhone), 5 A, 6 A (control) y A (Quitar)»
- Anotaciones del orquestador (no son palabras del dueño), qué es cada A:
  - 1: «Desayuno incluido»: bajo cada noche que incluye algo se lee «{producto} incluido», con el nombre del producto. Hay 0 noches en $ 0 en las tres bases reales (DEC-RES-106).
  - 2: una ficha de alta rápida puede ser responsable de una cuenta si tiene documento cargado; hoy lo rechaza la base (migración 0214) y cambiarlo requiere una migración nueva (número a asignar) o una marca de atajo, después de llegar a main (DEC-CLI-005).
  - 3: sin documento no se crea ficha; con documento se crea al entrar o al cargarlo con el huésped en la casa (DEC-RES-105, confirmada).
  - 4: textos «Hay cambios sin guardar» (ya existente), «Si salís ahora se pierde lo que escribiste.», «Seguir editando» y «Salir sin guardar»; en Safari de iPhone y iPad no hay aviso (límite escrito) y no se conserva borrador (DEC-PAN-141).
  - 5: «Ajustar imputación» de Compras: la misma regla y el mismo texto de la diferencia entre sucursales que al cargar un gasto (DEC-COM-240).
  - 6: con archivo cargado se oculta el control vacío del navegador (cambiar es «Quitar» con confirmación más «Adjuntar», sin texto nuevo); «Quitar» pregunta «¿Quitar este archivo del presupuesto?» solo si hay archivo (DEC-VEN-141).
- Respuesta aparte, el mismo día, sobre la flecha de «Volver»:
  - Cita: «con la palabra visible»
  - La pregunta del orquestador fue «¿< Volver con la palabra visible o solo la flecha?» (DEC-PAN-142, complementa DEC-PAN-132).
- Sobre «Emitir factura» y las diferencias, cita del dueño: «ok dale por ahora que no choquen»
- Anotaciones del orquestador sobre la flecha (no son palabras del dueño):
  - «Emitir factura» (2 rutas) y `/compras/diferencias/[id]` quedan sin flecha por ahora: habría dos «Volver» con sentido distinto y ya tienen salida propia.
  - Cambiar la flecha de Emitir (vuelve un paso) es una idea futura que necesita el OK del dueño.
- Anotación del orquestador (no es palabra del dueño en esta hoja): DEC-COM-229, el aviso «La factura tiene diferencias sin resolver.» al pagar, pasa a CONFIRMADA sin cambiar su contenido: la decisión ya estaba citada en la entrada («Un aviso, sin bloqueo. Si tres vías») y el texto lo aceptó el orquestador (fila 173).
- Las respuestas a una hoja no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-73. Hoja 11: valor anterior del huésped, cocina, dividir la cuenta, adjuntos, trazabilidad, flechas «Volver», declarar pago y deudas del Guardián

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «1 A, 2 A, 3 A, 4 A, 5 A (texto del aviso ok), 6 A, 7 A (orden 6, 7, 5, 4), 8 B, 9 A, 10 A, 11 A (el plan con fecha de cierre por ítem)»
- Anotaciones del orquestador (no son palabras del dueño), qué es cada letra:
  - 1: del huésped se guarda el valor anterior de documento, teléfono y correo y se puede ver (reponer es reescribirlo a mano), con quién lo cambió y cuándo; se vacía al anonimizar (DEC-RES-107).
  - 2: lo ve solo gerente o administrador, con un permiso nuevo (DEC-RES-108).
  - 3: se construye después de main, con las demás migraciones.
  - 4: en la nota de cocina y en «sale ahora / después» queda solo que cambió, quién y cuándo, sin el texto anterior (DEC-SAL-024).
  - 5: dividir la cuenta no se deshace (reafirma DEC-SAL-016) y antes de confirmar se avisa «Esto no se deshace. Si te equivocás, corregí plato por plato.» (DEC-SAL-025).
  - 6: adjuntos de factura: «empleado» es el rol Empleado, que ve y descarga; quien carga la factura (gerente, administrador, operador) sube. PENDIENTE: no se asienta como decisión y el orquestador lo vuelve a preguntar (ver la nota siguiente).
  - 7: trazabilidad después de main, en este orden: cargas por script que firman como gerente, registro de acceso por grupo, historial de ingresos y descargas (DEC-AUD-007).
  - 8: no hay pantalla «quién hizo qué» por ahora (DEC-PAN-143).
  - 9: las flechas propias (ficha de mesa, cobro, ticket del cliente, mesas, impresoras, clientes) también llevan la palabra «Volver», en un PR aparte (DEC-PAN-144).
  - 10: sin el módulo Caja se puede declarar un pago que no pasa por la caja (transferencia, cheque); el efectivo lo sigue pidiendo (DEC-COM-241).
  - 11: las deudas del Guardián que vencen el 20/01 se renuevan por 90 días como máximo, con plan y fecha de cierre por ítem (DEC-CI-015).
- Nota de Registro sobre el punto 6: en el sistema el rol que se muestra como «Empleado» es el mismo «operador», y de fábrica tiene el permiso de cargar facturas, con el que hoy también adjunta (DEC-COM-192). La descripción dice a la vez que el Empleado solo ve y descarga (como DEC-COM-203, «sin subir ni borrar») y que el operador sube. No se modificó DEC-COM-192 ni DEC-COM-203 hasta aclararlo.
- Las respuestas a una hoja no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-74. Adjuntos de factura: el Empleado sube y anula

- Fecha: 24/12/2026
- Fecha en hora de Argentina.
- Cita: «A. El Empleado puede subir y anular archivos de una factura, igual que Gerente y Administrador. Condiciones (si algo ya está hecho, decime dónde): - Anular no borra: el archivo queda visible como «Anulado», con quién, cuándo y motivo, y se puede seguir abriendo. - Anular el archivo no cambia la factura, ni la deuda, ni los pagos. - El Empleado solo llega a facturas de sus sucursales. Lo valida el servidor, también al descargar. - Un doble clic no sube el archivo dos veces ni lo anula dos veces. - Pagar la factura sigue pidiendo el permiso de pagos.»
- Anotaciones del orquestador (no son palabras del dueño):
  - Responde el punto 6 de la hoja 11, que había quedado pendiente en A-73. «Empleado» es el rol OPERADOR.
  - DEC-COM-203 queda corregida en «sin subir ni borrar» (DEC-COM-242). De DEC-COM-192 no cambia quién puede: rige el permiso de cargar la factura y el alcance por sucursales; adjuntar a un pago sigue pidiendo pagar.
  - Lo nuevo respecto de lo construido: los archivos anulados hoy no se listan ni se bajan; pasan a listarse como «Anulado» y a poder abrirse (DEC-COM-243).
- Las respuestas a una hoja no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-75. Informe de anulaciones: permiso, textos y totales separados

- Fecha: 25/12/2026
- Cita (25/12, 17:16; totales): «De acuerdo: tickets en la etapa 1 y sin la leyenda. Los totales de «Ticket», «Cuenta» y «Producto» van separados, para no contar dos veces la misma venta.»
- Cita (25/12, 14:22; permiso, textos y detalle): «Sí a los quince y al de roles, y sumá lo que falta para entender cada caso en el Detalle: «Mesa o ticket»; «Autorizó», cuando hubo autorización; «Cuenta ya mostrada»: sí o no; «Qué pasó con el producto»: volvió al stock, o se perdió o se consumió; «Sin ticket nuevo», para los anulados por corrección que no se volvieron a cobrar; filtro «Sucursal», solo con las que la persona puede ver. En el total por persona, aclarar: «Muestra quién registró la anulación. No indica por sí solo un error.»»
- Cita (25/12, 14:31; tickets): «Sí, con una condición: mientras falten los tickets, el informe lo dice arriba… «Este informe todavía no incluye tickets anulados después de cobrar.» Si los tickets anulados ya se pueden listar sin migración… sumalos a la primera etapa y dejá solo «Sin ticket nuevo» para la etapa 4.»
- Anotaciones del orquestador (no son palabras del dueño): DEC-IDE-016.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-76. Parte de mesa anulada, cuenta corriente, factura de la estadía, compensación y pagos

- Fecha: 26/12/2026
- Cita (26/12; mensaje del dueño copiado entero):

> 1. B, después de migrar el hotel. #1423 puede seguir con A. Mientras tanto, si se puede sin migración, en PR chico aparte: al anular el ticket de una parte de una mesa dividida, avisar antes de confirmar: «Es una parte de una mesa dividida. Si la anulás, no vas a poder volver a cobrarla desde la mesa.» Decime cómo se vuelve a cobrar hoy («Cobrar de nuevo», venta rápida) y sumalo al aviso. Para el plan de B: vuelve a quedar pendiente solo si se anuló para corregir. Si la venta no se va a cobrar, queda anulada con su motivo; la pantalla deja de decir «Cobrada»; el stock se descuenta una sola vez, y dos cajas a la vez no la cobran dos veces; qué pasa si la mesa ya se liberó o la ocupa otro cliente. Listame también las partes que ya quedaron así, solo para revisar. 2. 2a sí. 2b sí. 2c no por ahora. 3. B, «Cuenta corriente», con su importe. No suma en «Pagado» ni en «Falta pagar». 4a Sí. 4b Sí al texto, pero pide solo lo que esa factura necesita. A un consumidor final, el documento se le exige desde el tope vigente ($ 10.000.000, como parámetro). Por debajo se puede facturar sin documento, salvo que el cliente quiera que figure. Es aparte de la regla de consumos a la habitación, que no cambia. 4c Sí al responsable como receptor propuesto, con dos cambios: quien factura lo ve y lo puede cambiar antes de emitir; y la letra sale de la condición de IVA, no de tener CUIT: responsable inscripto o monotributista, A; exento o consumidor final, B. Con documento extranjero, confirma una persona. Si corresponde factura T, no se emite una B sin que alguien lo decida. 4d Sí, con una condición: espera TODA la factura de la estadía. No puede salir una factura que saltee esa noche sin avisar. Queda en pendientes, diciendo qué noche y qué concepto falta pasar. 5a A sí, B no. 5b CAMBIAR: no cuenta como «Cobrada». Dice «Saldado por compensación», igual que ya existe «Saldado con nota de crédito», y no suma en la caja ni en lo cobrado. Sí se puede facturar, porque la venta existió y se pagó con la deuda. Compensar un ticket sin factura: no lo dejes solo anotado. Contradice DEC-CCL-023. Decime si ya pasó con datos reales y proponeme cómo cerrarlo, sin construir: que se facture primero y se compense después. 6. Sí. 7. De acuerdo.

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - Los puntos se refieren a: 1, la parte de mesa dividida anulada (DEC-VEN-154); 2, DEC-VEN-153; 3, una parte en cuenta corriente; 4, Fiscal; 5, compensación; 6, Pagos.
  - Asentadas como decisión: DEC-VEN-155 a DEC-VEN-158, DEC-FIS-061 a DEC-FIS-065, DEC-CCL-036, DEC-CCL-037, DEC-COM-259 y DEC-CI-016.
  - DEC-VEN-154 queda corregida por DEC-VEN-155. DEC-VEN-153 no se modifica: las respuestas 2a y 2b coinciden con ella (DEC-VEN-158), pero no se preguntó por el aviso al cobrar una parte.
  - La compensación de un ticket sin factura queda abierta: el dueño pidió saber si ya pasó con datos reales y una propuesta de cierre, sin construir. DEC-CCL-023 no se modifica.
- Enunciados de la hoja que el orquestador le mandó al dueño (texto del orquestador):
  - 1: «Hoy, si se cobra una parte de una mesa dividida y después se anula ese ticket con devolución, la parte queda cerrada y NO se puede volver a cobrar desde la mesa; la pantalla del personal sigue diciendo «Cobrada». A) Dejarlo así (DEC-VEN-154): la parte anulada no figura en el papel. B) Que la parte vuelva a quedar pendiente y se pueda cobrar de nuevo.»
  - 2: «2a. Si después de imprimir «Toda la mesa» se cobra una parte, el papel nuevo dice «Reemplaza a la cuenta de las {hora}.» (no «Reimpresión»), porque cambian «Pagado» y «Falta pagar». 2b. El papel de una parte dice cuál es: «Mesa 22 · Cuenta 1». 2c. Si se imprime «Toda la mesa», se agrega algo a la Cuenta 3 y se imprime esa parte sola, el papel NO dice «Reemplaza a la cuenta de las…» (es el primer papel propio de esa parte): ¿que lo diga también ahí?»
  - 3: «Hoy una parte cargada a cuenta corriente sale en el papel como «Pagado». A) Dejarlo. B) Que diga «Cuenta corriente» (frase que ya existe).»
  - 4a: «Aviso al cargar una tarifa o producto cuando una misma noche suma productos con IVA distinto (no impide guardar; no sugiere cambiar la alícuota): «Con esta tarifa, una misma noche suma productos con distinto IVA. Así la factura de la estadía no se puede emitir y queda pendiente. Avisale a administración antes de usarla.»»
  - 4b: «Para facturar falta {el documento | la condición de IVA | el domicilio} del cliente. Completalo en su ficha, o pedíselo a alguien con el permiso «Editar clientes y proveedores».» (con acceso «Abrir ficha del cliente»).
  - 5a: «Venta a cuenta de $1.000. Caso A: el cliente la pagó desde su cuenta (debe $0): ¿se factura aunque la empresa no facture antes de cobrar? Caso B: se saldó solo con una nota de crédito, sin cobro: no se factura (queda como hoy).»
  - 6: «Si se aplica un anticipo o saldo a favor a una factura que ya está en un pedido, también se pregunta «¿Este pago es el del pedido {PP}?», igual que con un pago común.»
  - 7: «Las tablas nuevas del vínculo entre cargos de la estadía y su factura son de Reservas (no de Fiscal), siguiendo el criterio de Ventas. No cambia lo que ves.»
- Estas respuestas no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-77. Consumos a la habitación: textos en la reserva, en el ticket y en «Cobrar»

- Fecha: 25/12/2026
- Cita 1 (25/12, tanda de las 17:34; respuestas sobre #1426, puntos 1 a 3 y cierre):

```text
1. B, con tu texto. Pero falta la otra mitad: en la reserva, Recepción tiene que ver el estado real. Si falta la ficha, no puede figurar solo «Permite cargar consumos a la habitación» encendido. Debajo, que diga qué falta y lleve a completarlo, por ejemplo: «Todavía no se pueden cargar consumos: falta completar la ficha.» Confirmame qué ficha es, para que el texto la nombre bien.
La regla no se afloja: sin ficha, no se carga. El servidor lo sigue controlando.
2. Sí, «Cargado a la habitación», con el número si entra: «Cargado a la habitación 102».
- No se suma como plata que falta en la caja del día: va en un total aparte.
- Cuando se paga la estadía, el ticket pasa solo a cobrado. Si la carga se anula, deja de decirlo.
- Es solo cómo se muestra: no cambia cómo se guarda la deuda.
3. Sí, queda como está y anotado como intencional. Pero «Cobrar» apagado tiene que decir por qué y qué hacer: «Para cobrar, primero abrí la caja. Si es para una habitación, cargalo desde una mesa.»
Anotá aparte, sin construir: cargar a la habitación no mueve efectivo, así que se podría permitir sin caja también en venta rápida. Lo decido si en el hotel se vuelve una molestia.
Pasá los textos nuevos por Diseño con la versión corregida.
Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Cita 2 (25/12, noche; punto 1):

```text
1. A. La regla mira si el cliente tiene documento HOY; pasaporte o documento extranjero también valen.
- Los consumos ya cargados quedan como están: solo frena los nuevos.
- Antes de migrar, listame cuántas estadías abiertas quedarían bloqueadas, para completar los documentos.
- En la reserva, el aviso queda así: «Todavía no se pueden cargar consumos: falta el documento del cliente.» Con acceso para completarlo.
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - En la cita 1, punto 1, «B, con tu texto» acepta el texto que propuso el orquestador como opción B: «Esta habitación no permite cargar consumos. Cobralo en el momento o avisá a Recepción.» La frase no es del dueño.
  - El aviso de la reserva que rige es el de la cita 2, que nombra el documento del cliente.
  - Idea del dueño para después, sin construir: permitir cargar a la habitación sin caja abierta también en venta rápida.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-78. Tandas del 26/12: pagos a proveedores, precuenta, anulaciones, clave personal, saldos y facturación

- Fecha: 26/12/2026
- Cita 1 (26/12, hoja de la tarde; mensaje del dueño copiado entero):

```text
1. Sí. El texto oficial del inciso c) pide nombre, domicilio y CUIT, y la RG 5866/2026 solo cambió el d). – En la salida del hotel no traba al huésped: la salida se registra y la factura queda en pendientes. – Nadie cambia la condición de IVA solo para que la factura salga. – Revisá que ningún turista extranjero sin CUIT esté cargado como «IVA no alcanzado»: quedaría trabado.
2. 2a, 2b, 2c y 2d: sí.
3. – 3a. Sí a los cuatro. Si un proveedor que ya existía no tenía contacto y se le carga el primero, se anota de dónde salió, como en uno nuevo. Si el contacto se borró y se volvió a cargar, cuenta como cambiado. – 3b. El nombre del permiso ya está aprobado: «Ver, cargar y confirmar el CBU de los proveedores». Espero los otros dos. – 3c. Sí, la misma persona puede cargar y confirmar, con permiso y registro de quién hizo cada cosa. Excepción: si el contacto cambió hace menos de 30 días, vale lo ya definido (contacto anterior u otra persona). – 3d. Sí, pero solo para hacer la pregunta. Un pedido cerrado a mano no puede impedir que esa factura se vuelva a pedir: avisa y deja seguir. – 3e. Conservar el respaldo de los pagos. Se vacían el contacto de confirmación y quién atendió; queda qué usuario confirmó, cuándo y por qué medio. El CBU conservado no se usa en pedidos nuevos y lo ve solo quien tiene el permiso. Revisá también el detalle de «Con problema»: es texto libre y puede tener datos personales. Si hay facturas o pagos pendientes, no se anonimiza. Decime cómo se vacía sin abrir la tabla a cambios comunes.
4. Sí, así: «Para volver a cobrarla, hacé una venta nueva en Venta rápida.» Confirmame que el stock queda descontado una sola vez.
5. – 5a. CAMBIAR, para no dejar al mozo sin salida: «No se pudo armar el papel. Mostrá la cuenta en pantalla y avisale a quien administra el sistema.» – 5b. Sí. – 5c. Sí a tu propuesta, igual que «Cuenta corriente». Siempre tiene que cerrar: total = pagado + cuenta corriente + cargado a la habitación + falta pagar.
6. Que lo diga, sin reabrir, y ANTES de confirmar: «Si anulás este cobro, la mesa no se vuelve a abrir. Para volver a cobrarla, hacé una venta nueva en Venta rápida.» Sumá la mesa entera al plan B de las partes anuladas, para después de migrar.
7. Sí al PR aparte, pero con un corte de red no se sabe si se anuló: el pedido pudo haber llegado. No puede decir «no se anuló nada». Texto: «Todavía no figura la anulación. Volvé a tocar “Anular”: si la anterior entró, no se anula dos veces.» Reintenta con la misma clave, con prueba del pedido que llega tarde.
8. – 8a. Sí: rama aparte, entra después de migrar. – 8b. Sí. No la puede revisar él mismo. Si no hay otra persona que pueda, va en el grupo aparte y en el correo diario. – 8c. Sí. Queda registrado quién borró la clave y le llega un correo a su dueño. – 8d. Sí. Marcar y desmarcar queda registrado: si no, se desmarca, se anula y se vuelve a marcar. – 8e. No vino en la hoja: salta de 8d a 8f. ¿Qué era? – 8f. Sí a la propuesta de Caja; reemplaza mi «pide la contraseña normal». Verificá una cosa: en un equipo compartido con la cuenta de Google abierta, ¿se puede volver a ingresar con un toque, sin contraseña? Si es así, cualquiera podría reponer la clave de otro. Decime cómo se evita. Mientras tanto, lo autorizado con una clave repuesta en las últimas 24 horas va a «Para revisar». – 8g. Sí. Imprimir la precuenta también cuenta como mostrarla. – 8h. Sí, queda. Sin ninguna opción marcada de antemano.
9. Sí se puede facturar, pero NO cuenta como plata cobrada: la plata entró con la primera venta. – Dice «Saldado con saldo a favor», no suma en la caja ni en lo cobrado del día, y se factura por el total: el saldo es una forma de pago, no un descuento. – Solo hay saldo a favor por lo que el cliente ya había pagado. Si la primera venta estaba impaga, la nota de crédito solo baja esa deuda. – Si ARCA rechaza la nota de crédito, ese saldo no se puede usar. – El mismo saldo no se usa dos veces ni se devuelve y además se aplica. Con prueba de dos cajas a la vez. – Si se paga una parte con saldo y otra con plata, se muestran los dos importes.
10. Sí, y lo exige el servidor. A quien no tiene permiso para facturar, decile a quién pedírselo. Antes de construir, decime qué pasa con las deudas que no tienen una venta para facturar, por ejemplo un saldo inicial.
11. Sí, y que el aviso diga la salida: facturar primero esa venta.
12. Copia restaurada. Solo cantidades, sin nombres ni documentos: estadías abiertas sin documento; facturas B ya emitidas a exentos o no alcanzados sin CUIT; clientes exentos o no alcanzados sin CUIT, y cuántos son extranjeros; ventas compensadas sin factura; partes de mesas divididas con el ticket anulado. Repetí los conteos justo antes de migrar, porque la copia queda vieja.
D. De acuerdo, espero los textos exactos.
```

- Cita 2 (26/12, 07:49, según el orquestador; mensaje del dueño copiado entero):

```text
1. Sí a los dos. «CBU cargado y confirmado» sale solo si quedó confirmado de verdad. «Reenviar» manda el mismo pedido con el mismo número, y un doble clic no manda dos mails. 2. Sí. 3. Sí, sin ninguna opción marcada de antemano. Confirmame este caso, con prueba: una mitad se cobró y la otra se anula. No puede volver al stock el plato entero ni descontarse dos veces. 4. Sí, solo en los renglones donde el precio unitario no da exacto. Se ven la cantidad y el importe del renglón, y la suma coincide con el total y con el ticket. 5a. CAMBIAR: «El cliente ya pagó {importe} de esta venta. Al anularla, ese importe queda a su favor en la cuenta.» Si la venta está facturada, primero va la nota de crédito: que el mismo importe no quede a favor dos veces. 5b. Sí. 5c. Sí. 8e: de acuerdo, no existe. El sí a la 1 aprueba los textos. NO es un «mergeá» de #1425 ni autoriza migrar.
```

- Cita 3 (26/12, tanda de las 07:52, según el orquestador):

```text
FACTURAR UNA VENTA A CUENTA IMPAGA. Sí, se puede facturar aunque «facturar antes de cobrar» esté apagada, con estos límites: 1. Solo ventas a cuenta ya cerradas y entregadas. Para mesas abiertas y demás ventas sin cobrar, la opción sigue funcionando igual que hoy. 2. Quién: gerente y administrador, como ya definí para facturar antes de cobrar. Lo controla el servidor. A quien no tiene el permiso, el aviso le dice a quién pedírselo. 3. El sistema no la emite solo: la factura siempre la decide una persona. 4. Facturar no cambia la deuda ni la caja: la venta sigue impaga hasta que se cobre o se compense. 5. Se factura una sola vez. Al cobrarla o compensarla después, no se ofrece facturar de nuevo. Con pruebas de doble clic y de dos personas facturando a la vez. 6. No se puede compensar hasta que ARCA la autorice. Si la rechaza o no responde, queda en pendientes y el aviso dice qué pasó. 7. Desde «Facturá primero esta venta. Después compensala.» se llega directo a facturar esa venta. Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Anotaciones del orquestador (no son palabras del dueño):
  - La cita 2 contesta una hoja de preguntas del orquestador: 1, los textos «CBU cargado y confirmado» y «Reenviar» (DEC-COM-251); 2, el anticipo (DEC-COM-259) con el texto «No se aplicó el anticipo. El pedido cambió mientras lo aplicabas. Revisalo y volvé a intentar.»; 3, DEC-VEN-160; 4, DEC-VEN-159; 5a, anular una venta a cuenta ya pagada; 5b, «Saldado por compensación y facturado»; 5c, «Saldado con saldo a favor».
  - Textos que aceptó el orquestador sin frase del dueño (SUPUESTO): «Tiene ventas sin facturar. Facturalas primero.» y «Pedile a un gerente o administrador que la facture.».
  - La cita 3 contesta la pregunta del orquestador sobre el choque de facturar una venta a cuenta impaga con «facturar antes de cobrar» apagada.
  - Punto 10 de la cita 1: la hoja decía «M1 propone el texto «Facturá primero esta venta. Después compensala.» ¿Lo aprobás y que compensar exija factura?». La respuesta del dueño («10. Sí, y lo exige el servidor. [...]») aprueba el texto y la exigencia.
  - Dato de una sesión (leído en código, no verificado por el orquestador ni por Registro) sobre la pregunta del punto 10: no existe «saldo inicial» de clientes ni ajuste manual; toda deuda sin venta ya tiene comprobante, así que exigir factura alcanza solo a tickets.
- Cada punto se asienta como decisión en el trabajo que lo construye, citando esta acta.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-79. Tanda del 26/12 (08:19): facturación de la estadía, factura T, avisos, plato compartido y saldo a favor

- Fecha: 26/12/2026
- Cita 1 (26/12, 08:19; mensaje del dueño copiado entero):

```text
RESPUESTAS (26/12, tanda de las 08:19)

1. Sí a los tres y a «Pendientes de facturar». Si faltan varias noches, un solo aviso las nombra a todas. En 1c, decime qué puede hacer hoy administración: si no tiene cómo resolverlo, es el caso real que te pedí avisarme y se construye. Nadie cambia la alícuota solo para que salga.

2. Sí. Pide solo lo que esa factura necesita.

3. CAMBIAR:
- El aviso sale solo si el pago puede ser del exterior: tarjeta o transferencia. Si todo se pagó en efectivo o con medios argentinos, va B sin aviso. Si no se sabe de dónde es la tarjeta, se pregunta.
- Texto: «Este huésped podría llevar factura T por el alojamiento y el desayuno (turista del exterior que paga con tarjeta o transferencia del exterior). El sistema todavía no la emite. Si corresponde, emitila en ARCA y cargala en comprobantes de venta. Si no corresponde, emití la B e indicá el motivo.»
- Motivos: «Pagó con un medio argentino o en efectivo», «Pagó una parte con otro medio», «No es turista del exterior» y «Otro», con detalle.
- «Se emitió la T» pide vincular el comprobante cargado. Marca como facturado solo lo que esa T incluye; los demás consumos siguen pendientes y van aparte.
- El alojamiento no puede quedar en una T y en una B a la vez. Lo impide la base.
- El total de la T viene con el IVA ya descontado. Decime cómo queda el saldo de la estadía: esa diferencia no puede figurar como deuda del huésped.
- El aviso se puede apagar por empresa, solo el gerente.

4. Sí, para los dos botones. Si no hay nadie con permiso, la salida se registra, la factura queda en «Pendientes de facturar» y se manda después.

5. Sí, y lo controla el servidor. Si la venta o la estadía ya tiene cliente, no se lo puede sacar al facturar para que salga como consumidor final. Cambiar la condición de IVA en la ficha queda registrado.

6. Sí. Muestra solo lo de ese ticket, sin dar acceso a las mesas.

7. Sí, con esta condición: el aviso no deja sin salida. Para un plato compartido: «Es parte de un plato compartido. Si lo volvés a vender, avisale a quien controla el stock: puede descontarse dos veces.» Y listame esos casos para corregirlos con un ajuste.

8. Sí.

9. De acuerdo. Las cuentas cerradas sin cobrar siguen siendo solo de gerente y administrador.

10. El primero, sí. El segundo, como los demás avisos: «Pedile a alguien con el permiso «{permiso}» que la facture.» Una empresa puede dárselo a otro rol.

11. De acuerdo. La seña cuenta como cobrada el día que entró, no otra vez al usarla.
```

- Cita 2 (26/12, justo después de la anterior; completa los puntos 1c y 3; copiada entera):

```text
COMPLETA MIS RESPUESTAS 1c Y 3 (26/12)

A. NOCHE CON DISTINTO IVA
Verificá en el código si hoy administración puede hacer esto, y qué falta:
1. Primero revisa si la alícuota de cada producto está bien. Si una está mal cargada, se corrige el producto, se anula el cargo y se vuelve a cargar. Queda registrado.
2. Si las dos son correctas, emite la factura en ARCA, con un renglón por cada IVA, la carga en comprobantes de venta y la vincula a la estadía. Esos cargos quedan facturados y no se pueden facturar otra vez.
Texto: «La noche del 25/12 suma productos con distinto IVA y el sistema todavía no puede emitir esa factura. Avisale a administración: tiene que revisar el IVA o emitirla en ARCA y cargarla.»
La solución de fondo es que el sistema separe la noche en un renglón por alícuota. Proponeme el plan, sin construir. Decime también si ya hay casos en la configuración del hotel: si los hay, va antes de usar la factura de la estadía.

B. SALDO CON FACTURA T
Un renglón negativo en la cuenta de la estadía: «Reintegro de IVA, factura T {número}».
- El importe sale de la T cargada, no lo calcula el sistema ni se escribe aparte. No puede superar el IVA del alojamiento y el desayuno. Los demás consumos no llevan reintegro.
- Se crea solo al vincular la T, una sola vez, aunque haya doble clic o dos personas a la vez. Vínculo y renglón se guardan juntos o no se guarda ninguno.
- No es un descuento, ni un pago, ni una nota de crédito: tiene su propio tipo. No entra en la caja ni baja las ventas en los informes.
- No se borra. Si la T se anula con nota de crédito T, un renglón contrario lo compensa. Si la nota es parcial, por su parte.
- Si el huésped ya había pagado el total, la diferencia queda a su favor y se devuelve por el camino que ya existe, con registro.
- Antes de cobrar, recepción tiene que poder ver cuánto se cobra con reintegro, para no cobrar de más y después devolver. Proponeme cómo, porque la T se emite cuando ya se verificó el medio de pago.
Mostrame un ejemplo con alojamiento, un consumo del restaurante y el saldo en cero.
```

- Cita 3 (26/12, 08:27; copiada entera):

```text
CIERRE DE FACTURA T (26/12, tanda de las 08:27)

A. ALOJAMIENTO CON DESAYUNO
En HDN no se vende alojamiento sin desayuno. Es un solo cargo y un solo renglón, «con desayuno», sin precio separado. En la T entra entero como alojamiento con desayuno. Si el huésped no desayuna, no se descuenta nada. Un desayuno vendido suelto es un consumo aparte. Que sea configuración de la tarifa, no una regla fija: otro hotel puede venderlo separado.

B. PREGUNTA AL FACTURAR: «¿Cómo pagó el alojamiento?»
Solo aparece si el responsable puede ser turista del exterior. Si los pagos ya registrados alcanzan para saberlo, viene contestada y se puede corregir.
1. «Todo con tarjeta o transferencia del exterior»: corresponde T. Muestra el aviso ya aprobado.
2. «Todo con medios argentinos o en efectivo»: va B. El efectivo en dólares o reales también entra acá.
3. «Una parte con cada uno»: va B por el total.
4. «Todavía no pagó o no se sabe»: no se emite. Queda en «Pendientes de facturar», y la salida se registra igual.
La respuesta reemplaza los motivos de pago que puse antes: no se pregunta dos veces. Quedan como motivos aparte «No es turista del exterior» y «Otro», con detalle.
Las respuestas 2 y 3 las puede dar recepción y emitir la B. Emitir B después de contestar la 1 lo hacen solo gerente y administrador, con motivo. Queda quién contestó y cuándo.

C. «QUITAR LA T VINCULADA»
Solo gerente y administrador, con motivo:
- «Se vinculó por error»;
- «Se anuló en ARCA»: pide vincular la nota de crédito T.
Confirmación: «Vas a quitar la factura T {número} de esta estadía. El reintegro de {importe} se anula y el alojamiento vuelve a quedar pendiente de facturar. Esto no anula la factura en ARCA.»
Botones: «Quitar» y «Volver».
- El vínculo y el renglón no se borran: se compensan con un registro nuevo, todo junto o nada. Un doble clic no lo hace dos veces.
- Si la estadía ya estaba saldada, avisa antes de confirmar: «La estadía va a quedar con {importe} por cobrar.»
- Si se quitó por error de vínculo, antes de emitir una B preguntar: «¿El huésped tiene otra factura T emitida por esta estadía?» Si la tiene, se vincula esa.

Si tus cuatro opciones o tu texto eran distintos, pegámelos.
```

- Cita 4 (26/12, 08:31; copiada entera; la última línea la mandó el dueño aparte):

```text
FACTURA T: EL SISTEMA AVISA, EL NEGOCIO DECIDE (26/12, tanda de las 08:31)

1. Sale la pregunta «¿Cómo pagó el alojamiento?» con sus cuatro opciones. No se construye.

2. Queda un solo aviso al facturar, si el responsable puede ser turista del exterior:
«Este huésped podría llevar factura T por el alojamiento con desayuno, si es turista del exterior y pagó con tarjeta o transferencia del exterior. El sistema todavía no la emite: se hace en ARCA y se carga en comprobantes de venta.»
Botones: «Emitir B» y «Se emitió la T».

3. Decide quien está facturando, con el permiso de facturar que ya tiene. Sin motivo obligatorio y sin pedir a un gerente. Queda registrado que vio el aviso, qué eligió, quién y cuándo.

4. Configuración por empresa, que cambia solo el gerente:
- el aviso, encendido o apagado. De fábrica, encendido;
- «Emitir B ante este aviso requiere gerente o administrador». De fábrica, apagado.

5. Si se equivocaron, tiene arreglo: nota de crédito de la B, el alojamiento vuelve a quedar pendiente y se vincula la T. Confirmame que ese camino funciona de punta a punta.

6. Siguen firmes, porque cuidan las cuentas y no son decisiones del negocio:
- el alojamiento no queda en una B y en una T a la vez;
- el reintegro sale de la T cargada, una sola vez, y no se borra;
- «Quitar la T vinculada» queda como lo definí: mueve el saldo.

CRITERIO GENERAL para lo que viene: si la norma no lo prohíbe y no rompe dinero, stock, permisos ni datos de otra empresa, el sistema avisa y deja seguir. Si creés que algo tiene que trabar, decime por qué antes de construirlo
```

- Cita 5 (26/12, 08:32; copiada entera):

```text
RESPUESTAS (26/12, tanda de las 08:32)

0. La pregunta «¿Cómo pagó el alojamiento?» ya no va: la reemplaza un aviso con «Emitir B» y «Se emitió la T». No hace falta que venga contestada.

1. Sí, como orden recomendado, sin trabar si lo hacen distinto. El importe a cobrar es el que queda después de vincular la T. Si la tarjeta se rechaza con la T ya emitida, pueden cobrar con otra tarjeta del exterior o anular la T con nota de crédito. Decime si cambiar de tarjeta obliga a rehacer la T.

2. Sí a los tres primeros. Los otros dos, así:
- Noche que no llegó: «Se puede pasar desde el {fecha}.»
- Documento: no frena el pase de las noches. Avisa «Falta el documento del cliente. Puede hacer falta para facturar.», con acceso a la ficha. Si hay un motivo técnico o de norma para frenarlo, decímelo antes de construir. Lo ya definido para consumos a la habitación no cambia.
- Sin cliente sí hace falta «Vincular cliente», porque la cuenta tiene que ser de alguien.

3. Sí, copiar los incluidos de la tarifa. Además:
- si no hay tarifa, se pueden marcar a mano, por ejemplo «Incluye desayuno»;
- los copiados se pueden sacar antes de guardar;
- el precio puesto a mano es el total: marcar desayuno no lo cambia;
- las noches ya cargadas no se tocan solas. Antes de facturar, alguien con permiso puede corregir si incluían desayuno, y queda registrado.

4. «Se anuló en ARCA»: hasta que se puedan importar notas de crédito T, que se pueda anotar a mano el número y la fecha, para no quedar sin salida.

5. De acuerdo con el resto. El renglón interno en $0 no se muestra en la pantalla ni en la factura.

Tarifas del hotel: decime en qué pantalla se cargan, qué datos pide y si conviene cargarlas antes o después de migrar.

Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Cita 6 (26/12, respuesta a una hoja del orquestador):

```text
Si: Decidir: que el aviso de la T diga «con desayuno» solo cuando la tarifa incluya desayuno. Recomiendo sí
```

- Cita 7 (26/12, 09:01; copiada entera):

```text
RESPUESTAS (26/12, tanda de las 09:01)

1. Sí, las noches se pasan aunque falte el documento, con ese aviso. Condiciones:
- la migración va en la rama de integración y no entra a main hasta migrar el hotel;
- antes, listame qué más depende hoy de esa regla. Consumos a la habitación y cuenta corriente siguen pidiendo lo mismo que ahora, controlado por el servidor y con prueba;
- se afloja solo para la cuenta de una estadía, no para cualquier cuenta;
- sigue haciendo falta un cliente vinculado;
- decime cómo se vuelve atrás si ya hay cuentas sin documento;
- si al salir queda saldo y falta el documento, que lo avise, sin trabar la salida: después es más difícil cobrar.

2. Tipo de habitación: sí, avisa y emite sin el tipo. El aviso deja elegirlo ahí mismo de la lista, como ya habíamos definido. Si siguen sin elegirlo, el renglón dice «Noche de alojamiento», con fechas y «con desayuno» si corresponde.

3. Nota de crédito T parcial: de acuerdo en dejarla afuera por ahora. La total a mano, sí. Si alguien tiene una parcial, el sistema dice que todavía no se puede cargar y a quién avisar. Anotalo como pendiente.
```

- Cita 8 (26/12, 09:23; tipo de habitación en la factura; como la transmitió el orquestador):

```text
Sí al orden, sin migración: 1. El tipo vendido, desde la reserva. 2. Si falta, el de la habitación asignada ESA noche, no la última: el huésped pudo cambiar de habitación. 3. Si tampoco hay habitación, avisa. Se puede elegir de la lista o emitir sin el tipo. Condiciones: - En el caso 2, antes de emitir se ve: «Tipo tomado de la habitación asignada. Cambialo si se vendió otro.» No traba. - Es solo para armar la factura: no se escribe en la reserva como si fuera el tipo vendido. - Lo que se eligió queda guardado en la factura, con quién la emitió. Si después cambia la habitación o su tipo, la factura no cambia. - Prueba: se vendió una single y se asignó una doble. Con el tipo vendido cargado, tiene que decir single. - En las noches nuevas, guardar siempre el tipo vendido, también con precio a mano, para que el caso 2 sea cada vez más raro. Los otros textos (nombre largo, nota de crédito T parcial y «Avisale a un administrador») ya van contestados en mi tanda de las 09:22.
```

- Cita 9 (26/12, 09:22; llegó después de la cita 8; como la transmitió el orquestador):

```text
RESPUESTAS (26/12, tanda de las 09:22) 1. Tipo de habitación: sí, se cierra cuando conteste Reservas. 2. «Avisale a un administrador»: sí, y reemplaza «Avisale a administración» en todos los avisos. En el hotel, «administración» es la oficina que paga a proveedores y se confunde. Si lo que falta es un permiso, sigue el otro formato: «Pedíselo a alguien con el permiso…». 3. Nota de crédito T parcial: «Esta nota de crédito T es parcial y el sistema todavía no la puede cargar. No se cambió nada en la cuenta. Avisale a un administrador.» Si el de Fiscal dice algo más que este no diga, pegámelo. 4. Nombre largo: no lo apruebo sin leerlo. Pegame el texto y decime si es el nombre del cliente o el del renglón. La regla es: - nunca se corta sin avisar; - antes de emitir se ve cómo va a salir y se puede acortar ahí mismo; - las fechas, la cantidad y «con desayuno» no se pierden: se acorta primero el nombre; - acortarlo en la factura no cambia la ficha ni la tarifa. Si es el nombre o la razón social del cliente, no se acorta a mano: decime cuál es el límite de ARCA y qué pasa hoy. 5. Texto de M1 para la venta compensada: sí. A quien ya tiene ese permiso no le muestra «o pedile a alguien…», sino el acceso a la compensación. 6. ME FALTAN DOS LISTAS para hacer mis tareas: - los cinco nombres exactos que espera `cliente-hdn`, y cuáles son «secret» y cuáles «variable», sin valores; - los nombres de las cuatro ramas, y si alguna tiene algo sin mergear o la usa un PR abierto.
```

- Anotaciones del orquestador (no son palabras del dueño):
  - El mensaje contesta una hoja de preguntas del orquestador con la misma numeración: 1, textos de Fiscal (pendiente de la estadía, 1a, 1b y 1c, y lista «Pendientes de facturar»); 2, aviso de qué falta para facturar (sumar «el nombre» y «el CUIT»); 3, posible factura T (la propuesta de Fiscal cambió); 4, permiso de «Emitir B» (gerente y administrador); 5, consumidor final y exento; 6, aviso de #1439 visible para todo el que puede anular; 7, plato compartido y stock; 8, el administrador puede editar el nombre para mostrar del gerente (DEC-IDE-017); 9, 10 y 11, supuestos del orquestador (la vía nueva de facturar, solo gerente y administrador; los dos avisos; rótulo «Saldado con saldo a favor» y seña).
  - La cita 2 completa los puntos 1c y 3. El plan para separar la noche por alícuota y el ejemplo con la factura T están pedidos a Fiscal; la verificación de anular y volver a cargar un cargo, a Reservas. El listado de casos del punto 7 está pedido a Caja.
  - La cita 3 reemplaza la propuesta de Fiscal que el orquestador le había llevado (la pregunta sobre cómo se pagó, con cuatro opciones, y la confirmación de «Quitar la T vinculada») y, en lo que dice, los motivos del punto 3 de la cita 1. Las citas anteriores quedan como están.
  - La cita 4 reemplaza de la cita 3 la pregunta sobre cómo se pagó y los motivos de pago, y deja firme «Quitar la T vinculada».
  - La cita 5 contesta la hoja del orquestador sobre el orden de cobro con reintegro (1), los cinco textos de «Cuenta de la estadía» (2) y copiar los incluidos al precio a mano (3).
  - En la cita 6, el texto para cuando la tarifa no incluye desayuno («por el alojamiento») es SUPUESTO del orquestador, no cita del dueño.
  - La cita 7 contesta la hoja del orquestador sobre pasar las noches sin documento (cita 5, punto 2), el tipo de habitación y la nota de crédito T parcial.
  - Pendiente anotado por pedido del dueño: cargar una nota de crédito T parcial queda afuera por ahora.
  - Cita 9 (la tanda de las 09:22 que nombra la cita 8): quedan aprobados «Avisale a un administrador», que reemplaza «Avisale a administración» en todos los avisos, y el texto de la nota de crédito T parcial. El punto 4 no aprueba ningún texto de nombre largo: Fiscal lo tiene que rehacer.
  - El punto 5 aprueba el texto de la venta compensada, que hasta acá tenía como fuente al orquestador. El punto 6 es un pedido de información, no una decisión.
  - Los dos textos que A-78 marca como SUPUESTO del orquestador quedan resueltos acá: «Tiene ventas sin facturar. Facturalas primero.» aprobado, y «Pedile a un gerente o administrador que la facture.» cambiado por el de la respuesta 10.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-80. Anular ventas con nota de crédito parcial o compensadas, y plata ya devuelta

- Fecha: 26/12/2026
- Pregunta del orquestador (no son palabras del dueño): «¿Aprobás que no se anule una venta cuando la nota de crédito aplicada es solo parcial, ni cuando está compensada, hasta anular la compensación?»
- Cita 1 (26/12; respuesta del dueño):

```text
Lo apruebo.
```

- Pregunta del orquestador (no son palabras del dueño): «¿De acuerdo con esto: si ya devolviste la plata y después emitís la nota de crédito, esa plata no queda además a favor del cliente?»
- Cita 2 (26/12; respuesta del dueño):

```text
Y si: ¿De acuerdo con esto: si ya devolviste la plata y después emitís la nota de crédito, esa plata no queda además a favor del cliente?. Porque deberian de estar vinculados llevar o algo asi el mismo sha??
```

- Anotaciones del orquestador (no son palabras del dueño):
  - La cita 2 es un sí a la regla, y pide que la devolución y la nota de crédito queden vinculadas.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-81. CBU del proveedor: confirmación de DEC-COM-251 y textos al cargarlo

- Fecha: 26/12/2026
- Cita 1 (26/12, noche; archivo de respuestas del dueño, como lo copió el orquestador):

```text
DEC-COM-251: sí, confirmada. Ya había aprobado los dos textos, «CBU cargado y confirmado» y «Reenviar», en la tanda del 26/12 de las 07:49, con sus condiciones.
```

- Cita 2 (26/12, noche; archivo de preguntas, antes de la pregunta que sigue):

```text
DEC-COM-261 y 262: pegame los textos exactos de CBU y alias y te los cierro. Hasta entonces siguen pendientes. Las reglas no cambian: el CBU se valida por sus dígitos, el alias no se puede validar así, y ningún texto puede dar a entender que el sistema comprobó de quién es la cuenta.
```

- Pregunta del orquestador (26/12, cerca de las 22:20; no son palabras del dueño): pidió el OK a estos cuatro textos exactos:
  - «El CUIT del titular no es válido. Revisá los números.» (cuit_del_titular_invalido)
  - «El alias no es válido. Usá de 6 a 20 letras sin acento, números, puntos o guiones.» (alias_invalido)
  - «Otra persona cambió el CBU. Volvé a abrir la ficha y revisalo.» (cbu_cambiado)
  - «Este proveedor no tiene teléfono ni email. Cargá al menos uno en sus datos para poder confirmar.» (sin_contacto)
- Cita 3 (26/12; respuesta del dueño a esa pregunta):

```text
Si tal cual
```

- Anotaciones de Registro (no son palabras del dueño):
  - Las citas y los textos son los que copió el orquestador; de su pregunta se asientan los cuatro textos, no la redacción completa.
  - DEC-COM-261 y DEC-COM-262 las asienta Pagos.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-82. Tiques y factura T, cobro en varias facturas, carga con atraso, refacturación y medios de pago

- Fecha: 28/12/2026

- Respuesta del dueño:

```text
5, tiques y factura T: que se puedan cargar a mano, figuren o no en ARCA. El aviso de factura T que ya aprobaste manda a cargarla en comprobantes de venta, y hoy esa carga la rechaza.
```

- Pregunta del orquestador (no son palabras del dueño): «8. Un cobro en más de una factura. Hoy un cobro puede estar vinculado a una sola factura vigente. ¿Se mantiene así?»
- Respuesta del dueño:

```text
8, un cobro en varias facturas: queda como está por ahora, pero no como regla definitiva.
```

- Pregunta del orquestador (no son palabras del dueño): «9. Carga diaria. ¿Cargan las facturas del otro sistema todos los días, o a veces con atraso? Eso define si el control «cobrado menos que lo mostrado» avisa el mismo día o después.»
- Respuesta del dueño:

```text
9, carga diaria: que funcione también si cargan con atraso, así no dependés de esa respuesta.
```

- Respuesta del dueño:

```text
la plata entró una sola vez. El cobro de la B 2912 tiene que pasar a la 2914, no cargarse de nuevo. (Acá una cosa es cargar la fac y vincular la, sino se vinculo no hay problema)
```

- Pregunta del orquestador (no son palabras del dueño): «¿Reciben cheques, aunque sea de vez en cuando?»
- Respuesta del dueño:

```text
Si
```

- Pregunta del orquestador (no son palabras del dueño): «¿Alguna empresa paga varias facturas con una sola transferencia?»
- Respuesta del dueño:

```text
Sí.
```

- Sobre el ticket y el comprobante del otro sistema. Antes, el dueño había dicho:

```text
A lo q yo me refiero es que el comprobante si es de restaurante debe crear un ticket   o deben crear antes un ticket en pedernal para vincular el cobro y descontar stock
```

- Pregunta del orquestador (no son palabras del dueño): «¿Confirmás que el ticket se hace siempre primero en Pedernal, y que el comprobante del otro sistema solo se carga y vincula después?»
- Respuesta del dueño (la doble barra, como la transmitió el orquestador):

```text
Sí, ticket primero en Pedernal y después vinculo el comprobante. // Por ahora. Eso asi no construimos nada nuevo
```

- Anotaciones del orquestador (no son palabras del dueño):
  - No consta si las facturas 2912 y 2914 son datos reales o de prueba; las decisiones no llevan esos números. El paréntesis de esa respuesta no se traduce a regla.
  - Las respuestas sobre cheques y transferencias son datos del negocio: no llevan decisión.
  - Sobre una fila de una hoja de ejemplo el dueño aclaró que era maqueta: no se asienta nada de ella.
  - La respuesta sobre el ticket primero vale «por ahora» y no pide construir nada. No cambia DEC-CVC-060.
  - Dato del orquestador, leído en la migración 0154: las líneas del comprobante cargado llevan concepto, neto, IVA y alícuota, no producto.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-84. Textos de la factura de estadía y de la «Cuenta de la estadía»

- Fecha: 28/12/2026
- Cita 1 (28/12; sobre la hoja de textos de la factura de estadía y «Pendientes de facturar»):

```text
Aprobados los cuatro textos de la factura
```

- Cita 2 (28/12, 18:31; texto 4, como la transmitió el orquestador):

```text
que diga qué falta
```

- Cita 3 (28/12, 18:31; «Cuenta de la estadía»):

```text
Sin cliente vinculado: botón apagado y, al lado, «Para pasar las noches, primero vinculá un cliente.», con el acceso «Vincular cliente».
```

```text
El huésped no entró: «Para pasar las noches, primero registrá la entrada del huésped.», una sola vez y con acceso a la reserva. Reemplaza a «Se puede pasar desde el…» hasta que entre.
```

```text
En 2 y 3, si no tiene permiso para hacerlo, dice a quién pedírselo. El servidor lo controla igual.
```

```text
Sin documento: de acuerdo, #1478 no se mergea sin la migración y la prueba. Va a la rama de integración y a main después de migrar el hotel, con mis condiciones del 26/12.
```

- Cita 4 (28/12, 18:31):

```text
Acta: los tres aprobados el 26/12 (tanda de las 08:32) son: «Cuenta de la estadía» «Noches sin pasar a la cuenta» «Todavía no hay cargos en esta cuenta.»
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - La cita 4 identifica los «tres primeros» de la cita 5 de A-79.
  - Las cuatro formas del texto 4 y el texto de la hoja de los textos 1 a 3 los transmitió el orquestador; están en DEC-FIS-068 a DEC-FIS-071.
  - «Sin pasar a la cuenta: {importe}», bajo el saldo, es una propuesta del dueño («Si demora este PR, va aparte»); no queda confirmada como definitiva y no lleva decisión.
  - El número A-83 queda reservado para los textos de «Verificando», que todavía no se asientan.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-85. Cobro del alojamiento, noche sin precio y salida anticipada

- Fecha: 28/12/2026

- Pregunta del orquestador (no son palabras del dueño): «¿Confirmás como tuyas las tres respuestas del cobro del alojamiento: sí cobrar sin documento, pagar todo al llegar es seña, y devolver con el permiso que ya existe en Caja?»
- Respuesta del dueño:

```text
Si
```

- Pregunta del orquestador (no son palabras del dueño): «¿Querés que la cuenta avise cuando una noche no tiene precio cargado?»
- Respuesta del dueño:

```text
Sí, que avise cuando una noche no tiene precio
```

- Sobre la salida anticipada, el dueño dijo (los puntos suspensivos son de la cita como se transmitió):

```text
si te vas 1 noche antes te la cobro, si ya te la reservé... Ergo queda a criterio del negocio con esto de que pueda modificar a mano los saldos
```

- Pregunta del orquestador (no son palabras del dueño): «¿Querés que después de registrar la salida se pueda seguir ajustando el precio de una noche o dando cortesía desde la pantalla de la reserva, con el mismo permiso y registro de hoy?»
- Respuesta del dueño:

```text
Si
```

- Aclaración del dueño, el mismo día, sobre lo anterior:

```text
Ojo con algo se puede dar cortesia sobre eso, pero no añadir productos
```

- Pregunta del orquestador sobre el aviso de noche sin precio (no son palabras del dueño; resumida como la transmitió): qué frase aprobaba, A «El saldo no incluye 2 noches sin precio.» o B «Hay noches sin precio: no están en el saldo.», y si aprobaba que el saldo diga «Sin precio» cuando ninguna noche tiene precio y no hay consumos ni cobros.
- Respuesta del dueño:

```text
La A, y que el saldo diga «Sin precio»
```

- Pregunta del orquestador (no son palabras del dueño): «¿Querés que después de registrar la salida se pueda poner precio a una noche que quedó sin precio, con el permiso de ajustar precios y con motivo, sin consumos nuevos?»
- Respuesta del dueño:

```text
Si
```

- Anotaciones del orquestador (no son palabras del dueño):
  - El «Si» confirma las tres respuestas del cobro: DEC-RES-119, DEC-RES-120 y DEC-RES-121 (con motivo y quién).
  - El texto del aviso de noche sin precio quedó aprobado: «El saldo no incluye {noches} sin precio.», con «1 noche» o la cantidad de noches (DEC-RES-122).
  - El «Si» a la pregunta sobre ajustar después de la salida, con la aclaración que le sigue, es DEC-RES-123: se ajusta lo ya cargado y no se añaden productos.
  - El «Si» sobre la noche que quedó sin precio es DEC-RES-124, que completa DEC-RES-123.
  - Para la salida anticipada rige DEC-RES-060: las noches no dormidas se cobran por defecto y se corrigen con ajuste de precio o cortesía, con permiso, motivo y registro; el saldo no se edita. No se asienta una decisión nueva.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-86. Pagos: aviso de otro pago registrado mientras se miraba la pantalla (pregunta 2c)

- Fecha: 26/12/2026 y 28/12/2026
- Texto del aviso (dueño, 26/12 noche, como lo transmitió el orquestador):

```text
Se registró otro pago de esta factura mientras mirabas la pantalla: {importe}. Si el tuyo es otro pago, registralo igual: lo que supere la deuda queda a favor del proveedor.
```

- Aclaración del mismo día:

```text
El mismo pago enviado dos veces por doble clic o corte de red se registra una sola vez y no muestra este aviso.
```

- Última oración de la respuesta del 26/12, después reemplazada:

```text
Si supera la deuda, sigue pidiendo confirmar y un motivo, como ya definí
```

- Respuesta del dueño del 28/12, que la reemplaza:

```text
La 1, dejarlo como está
```

- Anotaciones del orquestador (no son palabras del dueño):
  - «La 1, dejarlo como está» significa que el excedente queda a favor del proveedor sin pedir confirmación ni motivo (D1 sin cambios).
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-87. Seña mal cargada

- Fecha: 28/12/2026
- Pregunta del orquestador (no son palabras del dueño): «Si alguien carga mal el importe de una seña, ¿querés que se pueda anularla con motivo, porque el dinero nunca entró como se cargó, o que se corrija devolviendo y volviendo a cobrar?»
- Respuesta del dueño:

```text
Anular con motivo
```

- Respuesta del dueño a los supuestos del orquestador sobre esa anulación:

```text
No te corrigió porque estoy de acuerdo: Corregirme solo si no querés el supuesto del permiso (anular una seña siempre pide el permiso de devolver) o el de caja cerrada.// Debe pedir todos los permisos correspondientes
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño de esta respuesta):
  - Se asienta en DEC-RES-125. Cambia lo que dice la especificación de caja y cobros: «Anular la seña no se puede».
  - Los supuestos que confirma esa respuesta (DEC-RES-126): anular una seña mal cargada siempre pide el permiso de devolver, con cualquier medio de pago; solo con la caja de ese cobro abierta (con la caja cerrada, la corrección es la devolución citando el cobro); y exige todos los permisos que correspondan a la operación.
  - El dueño había definido además, sobre anular un ingreso (A-66, punto B2), que un ingreso ya aplicado no se anula sin deshacer antes la aplicación.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-88. Pedido de pago cerrado, noche sin precio tras la salida, platos sin enviar y textos

- Fecha: 28/12/2026 (hora de Argentina; mensajes entre las 23:30 y las 23:58)
- Cita 1 (28/12):

```text
Apruebo el texto 3d. El supuesto de la estadía es xq sino uno podria cargar en una estadia pasada se entiende?
```

- Cita 2 (28/12):

```text
A, y que avise al registrar la salida
```

- Cita 3 (28/12):

```text
Que los platos sigan trabando
```

- Cita 4 (28/12):

```text
Qprovados los textos
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Cita 1: aprueba el texto 3d de Pagos, el aviso en «Pedir el pago», antes del botón: «La factura {factura} ya se pidió en el pedido {pedido}, que está cerrado. Si la pedís de nuevo, revisá que no se haya pagado.» La segunda oración de la cita («El supuesto de la estadía es xq...») es sobre el supuesto de Reservas de la tarifa en la estadía, no sobre Pagos.
  - Cita 2: es la opción A de #1486: una noche que nunca tuvo precio no se puede cobrar después de la salida, hay que cargarla antes; y se avisa al registrar la salida con «El saldo no incluye {noches} sin precio.». El dueño no objetó reusar ese texto: es SUPUESTO del orquestador. La lista de salidas con saldo o sin precio (A-67, punto 3) no se construye ahora. El orquestador la considera la regla de DEC-RES-123 y DEC-RES-124.
  - Cita 3: el cobro con platos sin enviar o en espera sigue trabando, con el texto ya aprobado «Esta mesa tiene platos sin enviar o en espera: {platos}. Envialos o sacalos antes de cobrar.» y el botón «Volver a la mesa».
  - Cita 4: se lee como «Aprobados los textos» (SUPUESTO del orquestador por el error de tipeo), sobre el archivo de textos del 28/12: «Esta venta tiene una nota de crédito por una parte. Para anularla, hacé antes la nota de crédito por el resto.», la etiqueta de permiso «Registrar cobros de reservas» y el botón «Registrar cobro».
  - Sin aprobar ni decidir: retener la seña al cancelar (queda solo devolver), las noches no dormidas en estadías finalizadas y el saldo a favor usado en parte.
  - Opciones que el orquestador le escribió al dueño para la cita 2 (no son palabras del dueño): «Opción A (estricta): una noche que NUNCA tuvo precio no se puede cobrar después de la salida (hay que cargarla antes)» y «Opción B (como está): se cobra con la tarifa elegida o la primera.»
  - El orquestador lee que la opción A acota DEC-RES-124 y no la reemplaza (SUPUESTO del orquestador): se puede poner precio a noches sin precio en una estadía que ya tuvo precio en alguna noche, vigente o anulada, porque el producto sale de ahí; no se permite cuando la estadía nunca tuvo precio. Se asienta en DEC-RES-127. La definición exacta del caso está pedida a Reservas.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-89. Noche ya facturada, sus textos y la factura de la estadía antes de migrar

- Fecha: 28/12/2026 (hora de Argentina)
- Pregunta del orquestador (no son palabras del dueño; como la transmitió): «¿Una noche que ya está facturada se bloquea, de modo que para bajarla, anularla o cambiarla haya que hacer antes la nota de crédito de esa factura, o querés que el sistema avise y deje cambiarla igual? Recomiendo bloquear…»
- Respuesta del dueño:

```text
Sí, bloquear. Y aprobado textos
```

- Pregunta del orquestador (no son palabras del dueño): «¿Tu «Si dale» significa que la factura de la estadía entre antes de migrar el hotel?»
- Respuesta del dueño (contestó repitiendo la pregunta):

```text
Si:
```

- Pregunta del orquestador (no son palabras del dueño): «¿Querés que la factura de los consumos cargados a la habitación también entre antes de migrar el hotel»
- Respuesta del dueño (contestó repitiendo la pregunta, empezando por «Si»; el resto de la repetición no se transmitió):

```text
Si:
```

- Anotaciones del orquestador (no son palabras del dueño):
  - La regla es DEC-FIS-073. El detalle viene de una propuesta de Fiscal: se corrige con la nota de crédito por el total de esa factura autorizada por ARCA, se liberan los cargos, se corrige y se factura de nuevo; con la factura pendiente o incierta la noche también queda bloqueada; rechazada o descartada, se libera sola; una noche agregada después va en otra factura; no hay nota de crédito parcial en esta tanda.
  - «aprobado textos» se lee como los cuatro textos del archivo textos-factura-estadia-para-ok-2026-12-29.md (SUPUESTO del orquestador), en DEC-FIS-074: «Esta noche ya está facturada en {factura}. Para cambiarla, hacé antes la nota de crédito de esa factura.»; el renglón «Facturada en {factura}» con el acceso «Ver factura»; el motivo «Lista para facturar»; y, reusado, «Estos cargos ya se están facturando. Mirá la factura en la lista de comprobantes.».
  - La segunda y la tercera respuesta son DEC-FIS-075.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-90. Textos de consumos facturados y un solo comprobante de la estadía

- Fecha: 28/12/2026 (hora de Argentina)
- Respuesta del dueño. Pegó el mensaje del orquestador; sus palabras son «Si :» al principio y lo que sigue a «//»:

```text
Si :
```

```text
para lo de un solo comprobante no aplica para varias señas o pagos parciales..., o clien5e extranjeros que es fact T y B...
```

- Texto del orquestador, citado por el dueño en esa respuesta (no son palabras del dueño):

```text
• Los textos de consumos («Este consumo ya está facturado…» y «Facturado en…») quedan como aceptados por mí. • Un solo comprobante para noches y consumos queda como supuesto de dinero, a confirmar por vos
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - El orquestador la lee así: los textos de consumos quedan aceptados (DEC-FIS-076), y el comprobante único queda confirmado como regla por defecto con límites: no aplica con varias señas o pagos parciales, ni con clientes extranjeros, que llevan factura T por el alojamiento y B por los consumos (DEC-FIS-077).
  - La lectura de los límites es SUPUESTO del orquestador hasta que Fiscal conteste cómo se arma.
  - «Si :» responde que sí a las dos viñetas. En la primera, «aceptados por mí» es la redacción del orquestador, y «a confirmar por vos» no es palabra del dueño.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-91. Cuándo se factura la estadía y la marca de las noches con factura T

- Fecha: 28/12/2026 (hora de Argentina)
- Preguntas del orquestador (no son palabras del dueño): «(1) Cuando entra una seña o un pago parcial, ¿hay que facturar esa plata en el momento, antes de pasar las noches, o alcanza con facturar después las noches y los consumos, eligiendo cuáles van en cada factura? Facturar en el momento es un tramo aparte y más grande. (2) Cuando se hace la factura T de un cliente extranjero en ARCA y se carga en el sistema, ¿querés que las noches queden marcadas como ya facturadas antes de migrar el hotel? Eso suma una migración más. Sin ella esas noches seguirían en pendientes y se podrían facturar de nuevo.»
- Respuesta del dueño:

```text
1 después facturar eligiendo, 2 sí marcar antes de migrar/// o sea facturar puede ser en el momento o despues, eso ya lo habamos sino se factura va otro comprobante te acordas?
```

- Pregunta del orquestador (no son palabras del dueño), después de lo anterior: «¿Querés que la factura de la seña al cobrarla (4a) entre antes de migrar junto con el cobro de la seña, o aceptás que las primeras señas queden sin factura el día del cobro hasta que esté?»
- Respuesta del dueño:

```text
Que entre antes de migrar
```

- Aclaración del dueño sobre la factura de la seña, el mismo día:

```text
También me refería a que uno se supone que estas cosas como señas pueden existir desde fiscal. ¿Por qué? Porque la reglamentación dice que si se fija el precio se tiene que facturar la seña. Entonces vos no es como que tenés una regla, sino que es, bueno, facturarlo o hacerle un recibo por esa plata que se recibió. Ninguna es como bloqueante y no 3w como que requierq mqs reglas creo q las que ya ecisten para facturar quiza reflqs desde el frontend o algo así contectuales pero no se que más...
```

- Otra aclaración del dueño sobre la seña, el mismo día:

```text
Ojo que si se cobro significa que esta pendiente eso lo sabes, no?...cualquier cosa consulta a Arca lo basico es que lo que no esta prohibido, esta permitido, y lo que no se puede afirmar al 100% no bloquea las otras soluciones como el caso de dar recibo o facturar.
```

- Otra aclaración del dueño sobre la seña y el recibo, el mismo día:

```text
Sobre lo ee arca si... Pero arca y cos tampoxo sabes al 100% si el hotel con esa tarifa ofrece una tarifa fija y no esta sujeta a modificaciones. Si esta sujeta a modificaciones es valido el recibo entendés?
```

- Pregunta del orquestador (no son palabras del dueño): «Y hoy el precio y saldo es modificable cierto?». Contestó que el precio se modifica a mano con permiso y motivo, y que el saldo lo calcula el servidor.
- Lo que dijo el dueño a partir de eso:

```text
Y bueno eso te responde de si sabrías si es fijo o modificable. Por eso las opciones para resolver...
```

- Anotaciones del orquestador (no son palabras del dueño):
  - La respuesta 1 es DEC-FIS-078 y la 2 es DEC-FIS-079 (carga manual, migración 0302).
  - Con «eso ya lo habamos» el dueño recuerda lo decidido el 25/12 (v3.1): la seña se factura el día que se cobra, con la factura del anticipo al cobrar (PR 4a) y A1 (PR 4b). Lo decidido no cambia. La última respuesta trae antes de migrar la factura de la seña al cobrarla (4a), en DEC-FIS-080; la nota de crédito de la seña (4b, A1) no se mencionó y sigue como estaba.
  - El orquestador lee la aclaración así (SUPUESTO suyo): la seña se puede cobrar sin traba fiscal; los caminos son facturarla o dar un recibo de esa plata; ninguno bloquea; sin reglas nuevas, solo las existentes y avisos contextuales en pantalla (DEC-FIS-081). Queda así hasta que Fiscal verifique la norma y diga qué recibo corresponde.
  - Sobre esa otra aclaración, el orquestador lee (SUPUESTO suyo, también en DEC-FIS-081): una seña cobrada ya es un pendiente de facturar que el sistema conoce; se factura o se da recibo desde pendientes; lo que no se puede afirmar al 100% no bloquea.
  - Sobre esta última, el orquestador lee (SUPUESTO suyo, en DEC-FIS-081): que el recibo sea válido depende de si el precio del hotel es fijo o modificable; el sistema no lo sabe, así que ofrece facturar o dar recibo y decide quien factura.
  - Sobre esto último, el orquestador lee (SUPUESTO suyo, en DEC-FIS-081): como el precio siempre es modificable, el sistema no puede saber si es fijo; se ofrecen las dos salidas (facturar la seña o dar recibo), decide quien factura, sin trabar el cobro y sin una marca nueva de precio fijo o modificable por tarifa.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-92. Importe propuesto al acreditar el resto de una factura

- Fecha: 28/12/2026 (hora de Argentina)
- Pregunta del orquestador (no son palabras del dueño): «Cuando una factura ya tiene una nota de crédito parcial y se abre la pantalla para acreditar el resto, ¿querés que la pantalla proponga el importe que falta, por ejemplo $600, dejándote cambiarlo y sin poner ningún tope?»
- Respuesta del dueño:

```text
Sí, que proponga lo que falta
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Se asienta en DEC-CCL-042. La pantalla propone el importe que falta por acreditar, editable y sin tope; el aviso al 100 % sigue y la regla «sin tope» (D-11) no cambia.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-93. Maqueta del mail del pedido de pago

- Fecha: 25/12/2026 (hora de Argentina)
- Palabra del dueño (quien: dueño), como la copió el orquestador, con sus errores de tipeo.
- Cita 1 (25/12, 14:41):

```text
MAQUETA DEL MAIL: aprobada como base, con estos cambios

1. Encabezado con color: «Solicitud de pago», el nombre del proveedor y, chico, PP-000041. Que se lea también impreso en blanco y negro.
2. La última fila de la tabla dice «Total a pagar».
3. Pago parcial: debajo del monto, en chico, «Saldo de una factura de $ 121.000,00».
4. CBU sin confirmar: «CBU sin confirmar. No transfieras hasta que te avisemos.» Al confirmarlo, el sistema avisa en el mismo hilo.
5. Sin CBU: «CBU pendiente. Te lo mandamos en este mismo correo.» Al cargarlo y confirmarlo, sale en el mismo hilo y con el mismo pedido, sin crear otro.
6. Antes de «Al pagar…»: «Se adjuntan {n} facturas.» o «Se adjunta la factura.» Si faltan algunas, dice cuántas van y lista las que faltan.
7. Nombre de cada adjunto: «Proveedor - Número - Sucursal.pdf».
8. Factura repartida entre sucursales: una sola fila, con el reparto escrito, nunca dos filas con el mismo número.
9. La respuesta se reconoce por el hilo y la dirección de respuesta, con el PP del asunto como ayuda. Si no es seguro, va a «Sin asignar».

Todo lo demás queda como en la maqueta. Decime si los avisos de 4 y 5 entran en la etapa 2 o en la 4. Si van en la 4, hasta entonces no uses esas frases, para no prometer algo que el sistema no hace.

Antes de darlo por terminado, mostrame una captura del mail real en Gmail del celular y en computadora. Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Cita 2 (25/12, 14:45; al abrir la maqueta v2):

```text
Me parece innecesario lode pagar antes
```

- Cita 3 (25/12, 14:46):

```text
MAQUETA V2: APROBADA, con estos ajustes

1. Sacá «Pagar antes del» de todo el mail y de la versión de texto. Si hay una urgencia, va en la nota. El vencimiento se sigue viendo dentro del sistema, al armar el lote.
2. En la vista de celular, el asunto dice $ 201.000,00 y el total $ 161.000,00. Tienen que salir del mismo cálculo. Agregá una prueba que falle si asunto, suma de facturas y total no coinciden.
3. Factura repartida: el adjunto lleva las sucursales, «Proveedor - Número - Centro y Lago.pdf». Con más de dos, «Varias sucursales».
4. Apruebo «Se adjunta 1 de 2 facturas. Faltan los archivos de estas facturas:». Con más de una, «Se adjuntan {n} de {m} facturas.»
5. Hasta la etapa 4, el mail dice solo «CBU sin confirmar» o «CBU pendiente», sin prometer un aviso.

Con esto el diseño del mail queda cerrado. Falta solo la captura del mail real en celular y computadora, cuando esté construido.

Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Anotaciones del orquestador (no son palabras del dueño):
  - El punto 5 de la cita 3 («CBU sin confirmar») fue reemplazado después por el dueño, el 25/12 por la tarde: el número del CBU sale en el mail solo si está confirmado; «CBU sin confirmar» deja de existir; sin confirmar o «Con problema», se elige confirmarlo en el momento o mandar con «CBU pendiente», sin número, titular, banco ni alias. Las palabras literales están en A-96.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-94. Respuestas del dueño a los 29 puntos pendientes

- Fecha: 29/12/2026 (hora de Argentina; mañana del 29/12)
- Respuesta del dueño (quien: dueño), completa y sin tocar:

```text
RESPUESTAS A «TODO LO QUE TENÉS QUE RESPONDER» (29/12)

RESUMEN
1 A con condición · 2 A · 3 A · 4 A · 5 A · 6 A con una precisión en (b) · 7 A · 8 sí a (a), (b) y (c); NO a (d) · 9 sí · 10 sí · 11 A · 12 las dos: retener y devolver · 13 a, b y c sí; d y e con otro texto ya aprobado · 14 de acuerdo · 15 sí · 16 sí · 17 sin motivo obligatorio · 18 sí · 19 aviso al gerente · 20 segundo usuario · 21 sí · 22 sí · 23 sí · 24 texto nuevo · 25 a 29 abajo.

BLOQUE 1

1. A: 4a y 4b van siempre juntos. Nunca 4a sola.
- Condición: el cobro de señas en el sistema se habilita en un cliente recién cuando están los dos. Hasta entonces el botón no aparece y el hotel sigue como hoy.
- Así la migración no depende de 4b. Si 4a y 4b no llegan, o si llevan migración y obligan a repetir el ensayo, el hotel se migra sin cobro de señas y los dos entran después. Decime si llevan migración.
- Sobre lo «NO VERIFICADO»: no depende solo de si congela el precio. En servicios, el IVA nace al terminar la prestación o al cobrar todo o parte del precio, lo que ocurra antes (Ley de IVA, art. 5 inc. b; RG 5866/2026, art. 1). Una seña a cuenta del precio se factura al cobrarla, aunque no lo congele. La excepción es un depósito en garantía de verdad, con condiciones escritas, y eso sigue para el contador. Por eso no elijo B. Que Fiscal lo coteje y corrija el aviso.
- Sigue lo del 25/12: primero la final y después la nota; la seña baja lo que falta pagar desde que se cobra, sin esperar a ARCA; y la prueba de que la nota de la seña no baja la deuda de otra venta es obligatoria.

2. A. Autorizadas + en trámite no pueden superar el total de la factura: lo controla el servidor, también si se edita el importe y con dos personas a la vez.
- Si ARCA rechaza una, su importe vuelve a estar disponible solo.
- La pantalla lo explica: «Hay una nota de crédito de {importe} en trámite en ARCA.»
- No cambia lo del 28/12: para DEVOLVER plata cuentan solo las autorizadas. Son dos cuentas distintas.

3. A. Ya lo había contestado el 26/12 (tanda de las 19:06). Los 30 días valen para la MISMA persona que cargó el contacto. Otra persona con el permiso puede confirmar el CBU enseguida. Mientras tanto el pedido puede salir con «CBU nuevo sin confirmar»: no se traba.

4. A. Decime además cuántos nombres de quien avisó ya quedaron en la auditoría y si hay forma de vaciarlos dejando registro. Solo la cantidad, sin tocar nada.

5. A. Reemplaza, en ese punto, lo que dije el 26/12 en 3e.

6. (a) Sí. (b) Sí, mientras ese ajuste esté pendiente. Si ya se compensó, vale (a) y no impide. Cuando no se puede anonimizar, el mensaje dice qué falta resolver y lleva ahí.

7. A: aprobada. Si no dice nada, administración cree que el adjunto se perdió. Con una sola factura, en singular: «No se adjunta la factura. Falta el archivo de esta factura:».

8.
- (a) Sí, como valor de fábrica. Si el cliente tiene un plazo de pago cargado, se usa ese.
- (b) Sí. La nota de crédito de una seña usa la alícuota con la que salió esa seña.
- (c) Sí por ahora. Sigue pendiente lo del 25/12: elegir si se muestra el descuento, de fábrica «no mostrar».
- (d) NO. Ya lo definí el 25/12, el 26/12 y el 28/12: el tipo vendido se guarda en cada noche nueva, también con precio a mano. La columna admite vacío, va en la rama de integración y a main después de migrar. Las noches viejas no se completan solas. Mientras tanto, el orden aprobado: tipo vendido, habitación asignada esa noche, aviso.

BLOQUE 2

9. Sí. Con acceso directo a hacer la nota. Si la nota por el resto ya está en trámite, no pide otra: dice que está en trámite.

10. Sí a la etiqueta, al botón y a los tres roles. Sí, era «Aprobados». Se habilita junto con el punto 1. Para anular rige lo ya definido: el operador anula solo lo suyo, en el día y con motivo; el resto, quien tenga el permiso.

11. A. Sin documento no se puede dejar saldo a favor: si se cancela, la seña se devuelve, se retiene o queda pendiente de resolver.

12. Las dos. Sí hay decisión mía, del 08/12: la penalidad la configura cada hotel y, de fábrica, al cancelar con menos de 48 horas se retiene la seña. NO construir «solo devolver».
- Al cancelar, el sistema propone según la política y la persona puede cambiarlo, con registro: devolver, retener todo o una parte, o dejar a favor si el cliente está identificado.
- Cancelación a tiempo: propone devolver.
- La penalidad se calcula en el momento de cancelar. Retenido + devuelto + a favor = seña cobrada, siempre.
- Seña ya facturada y retenida: no se emite nada más. Devuelta: nota de crédito por lo devuelto. Cobrada sin factura y retenida: va a «Pendientes de facturar».
- Doble clic o dos personas cancelando a la vez: una sola cancelación y un solo movimiento.
- Si retener lleva más trabajo, pasame el plan. Mientras tanto la seña queda «pendiente de resolver»; no se devuelve sola.

13.
- a. Sí. A quien no puede hacer la nota, decile a quién pedírsela.
- b. Sí.
- c. Sí.
- d y e. CAMBIAR por el que ya aprobé el 25/12 para este mismo caso (texto 7): «Otra persona ya facturó o está facturando esta estadía. Mirá la factura en la lista de comprobantes.» El propuesto dice «se están facturando» y la factura puede estar emitida.

14. De acuerdo.

BLOQUE 3
Criterio: el sistema avisa y el negocio decide. Un control no deja esperando al cliente. Todo va después de migrar, salvo lo que no lleve migración, sirva por sí solo y no obligue a repetir el ensayo.

15. Sí, pero que sea el mismo resumen diario y la misma lista «Para revisar» ya aprobados, no otro reporte.
16. Sí. Es parte de lo aprobado el 25/12: con la cuenta mostrada, bajar lo que se cobra pide autorización. El motivo puede entrar antes.
17. No obligatorio. Se escribiría «no vino» y no controla nada. Queda quién y cuándo, el motivo es opcional, y sale en el reporte del 15, destacado si la reserva tenía plata cobrada. Entiendo que habla de reservas del hotel; si es otra cosa, decímelo.
18. Sí, sin impedir el cierre: «No sé de dónde sale» es una respuesta válida.
19. Alcanza con el aviso al gerente, con motivo y en «Para revisar». No solo administrador.
20. Un segundo usuario, con la misma forma de autorizar del plan B. Si no hay quien autorice, se corrige igual, queda «sin autorizar» y va primero en «Para revisar». Hasta que exista esa autorización: motivo y «Para revisar».
21. Sí, permiso propio y delegable, con motivo. Al crearlo, quien hoy puede sigue pudiendo. Si el consumo ya está facturado, primero la nota de crédito.
22. Sí, configurable por empresa. Se puede volver a contar, pero el primer conteo queda registrado.

BLOQUE 4

23. Sí. Arriba: «5 noches reservadas · 2 utilizadas». En cada noche no dormida: «No utilizada», con texto y no solo con color. No cambia precios ni lo que se debe.

24. Solo cuando queda menos: «El cliente ya pagó {importe} de esta venta. Al anularla, le quedan {disponible} a favor: el resto ya lo usó en otra venta.» Si queda todo, sigue el texto ya aprobado. El importe lo calcula el servidor al confirmar.

BLOQUE 5

25. Borro cuatro. `claude/capturas-quitar` espera: falta que me confirmes si #1357 enlaza sus cuatro imágenes. Si no las enlaza, la borro también.
26. Sí, me importa. Sacá el nombre de los archivos actuales, sin reescribir el historial. Decime además, sin hacer nada:
- si en el repositorio o en su historial hay claves o datos de clientes, huéspedes o proveedores. Si aparece una clave, avisame enseguida: hay que cambiarla;
- si hay un motivo para que el repositorio sea público, y qué se pierde o cuánto cuesta pasarlo a privado.
27. Sí, repetilo justo antes de migrar, solo cantidades. Cualquier consulta a producción, aunque sea de solo lectura, me la pasás antes con el texto exacto.
28. Sí.
29. Sí, sin cambios.

Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - El dueño respondió a un archivo del orquestador con los puntos numerados; los enunciados y las opciones de ese archivo no están copiados acá.
  - Decisiones asentadas con esta acta: DEC-FIS-083 (punto 1; corrige DEC-FIS-080 y DEC-FIS-081), DEC-CCL-043 (2), DEC-COM-266 (5 y 6), DEC-RES-129 (10), DEC-RES-128 (11), DEC-RES-130 (12), DEC-FIS-084 (13 d y e), DEC-RES-131 (23) y DEC-CCL-044 (24).
  - El punto 7 lo asienta Pagos (DEC-COM-267). Con los enunciados de abajo se asentaron además: DEC-COM-268 (3), DEC-COM-269 (4), DEC-FIS-085 (8 a a c), DEC-RES-132 (8 d), DEC-CCL-045 (9), DEC-FIS-087 (13 a a c) y DEC-AUD-008 a DEC-AUD-015 (15 a 22). Los puntos 14 y 25 a 29 no llevan decisión.
  - La decisión del 08/12 sobre la penalidad que nombra el punto 12 no está localizada (ni en las actas ni en los repositorios, ni en las notas del orquestador): queda con la cita de este punto.
  - Enunciados del orquestador a los que respondió el dueño (no son palabras del dueño; la flecha indica la respuesta que el orquestador resume):

```text
- 3 (COM): proveedor que ya existía y recibe su primer contacto: ¿espera de 30 días para confirmar el CBU? → respuesta A (misma persona espera 30 días; otra con permiso confirma enseguida; el pedido puede salir con «CBU nuevo sin confirmar»). Crear DEC.
- 4 (COM): al anonimizar un proveedor con CBU «Con problema», ¿se vacían quién avisó y el detalle? → A (se vacían; queda quién lo registró y cuándo; desde ahora la auditoría deja de guardar el nombre de quien avisó). Crear DEC.
- 8 (FIS): (a) vencimiento de pago de la factura de la estadía = hoy de fábrica (si el cliente tiene plazo cargado, ese); (b) alícuota de IVA vigente al facturar; la NC de una seña usa la alícuota con que salió la seña; (c) la factura sale sin precio de lista ni descuento por ahora (pendiente: elegir si se muestra el descuento, de fábrica «no mostrar»); (d) el tipo de habitación vendido NO queda sin guardar: se guarda en cada noche nueva, columna que admite vacío (respuesta NO). Crear DEC (puede ir junta o 2).
- 9 (CCL/VEN): texto al anular una venta con nota de crédito por una parte: «Esta venta tiene una nota de crédito por una parte. Para anularla, hacé antes la nota de crédito por el resto.» → sí, con acceso directo a hacer la nota; si ya está en trámite, dice que está en trámite. Crear DEC.
- 13 a, b, c (FIS): a) aviso en la cuenta de una noche facturada que se quiere cambiar: «Esta noche ya está facturada en {factura}. Para cambiarla, hacé antes la nota de crédito de esa factura.» (a quien no puede hacer la nota, decirle a quién pedírsela); b) en el renglón de la noche: «Facturada en {factura}» con acceso «Ver factura»; c) columna «Motivo» de «Pendientes de facturar»: «Lista para facturar». → sí a los tres.
- 15 a 22 (auditoría, tema CAJ/AUD según tu lista de familias): 15 reporte diario de excepciones por usuario; 16 motivo obligatorio al quitar un plato después de imprimir la cuenta; 17 motivo obligatorio al marcar «no vino»; 18 explicación obligatoria al reconocer una diferencia de arqueo; 19 anular un ticket cargado a cuenta corriente: ¿solo administrador o aviso al gerente?; 20 corregir un cobro de efectivo a otro medio: ¿administrador o segundo usuario?; 21 anular un consumo cargado a una habitación: ¿permiso propio delegable?; 22 arqueo ciego (diferencia después de declarar lo contado): ¿sí o no? → respuestas del dueño en A-94 (15 sí, mismo resumen/«Para revisar»; 16 sí; 17 sin motivo obligatorio; 18 sí sin impedir cierre; 19 aviso al gerente; 20 segundo usuario; 21 sí; 22 sí por empresa). Todas con «después de migrar salvo lo que no lleve migración, sirva solo y no repita el ensayo».
- 14 y 25 a 29: sin DEC (aviso de próximo texto y tareas operativas).
```

- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-95. Etapa 1 de Pagos, informe y mail del lote (respuestas del 25/12 a las 14:36)

- Fecha: 25/12/2026 (hora de Argentina, 14:36)
- Mensaje del dueño (quien: dueño), completo y como lo copió el orquestador:

```text
RESPUESTAS (25/12, tanda de las 14:36)

ETAPA 1: apruebo los diez textos (10 al 25) y los 30 días del texto 17. Ese aviso no traba. Pagos puede construirla en rama, sin que entre a main hasta migrar el hotel.
INFORME: apruebo «Ticket», «Producto» y «Cuenta».

LOTE: CAMBIO EL MAIL. Un mail por proveedor, con un solo CBU. Reemplaza lo que dije de un mail para varios proveedores.

Asunto: Solicitud de pago PP-000041 · Almacén Los Ceibos SRL · $ 201.000,00

Hola. Solicitamos el pago por transferencia de estas facturas:

| Factura | Sucursal | Monto |
|---|---|---|
| A 0005-00001187 | Centro | $ 121.000,00 |
| A 0005-00001190 | Lago | $ 80.000,00 |
| Total | | $ 201.000,00 |

Pagar antes del: 30/12/2026

Datos para la transferencia
Titular: Almacén Los Ceibos SRL
CUIT: 30-00000000-1
Banco: Banco del Ejemplo
CBU: 0000000000000000000001
Alias: ceibos.almacen

Nota: (solo si se escribió una)

Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, el certificado de retención.

REGLAS
- Tabla de verdad, que se lea bien en el celular, y también una versión de texto simple.
- «Pagar antes del» es el vencimiento más próximo. Si no hay, no sale.
- Si una factura tiene un pago parcial, el monto es lo que falta pagar.
- Alias, sin confirmar y pendiente: como ya estaba decidido.
- Si se tildan facturas de varios proveedores, se arma un pedido y un mail por cada uno. Antes de enviar avisa: «Se van a mandar {n} mails, uno por proveedor.»
- Si uno falla, los demás salen igual. Muestra cuál falló y se reintenta solo ese, sin repetir los otros.

TEXTOS DEL LOTE
- 1, 2, 7 y 9: reemplazados por los del mail de arriba.
- 41: queda solo el número de factura, sin el proveedor.
- 37: «Los archivos de {proveedor} pesan más de lo que admite un mail. Sacá facturas o mandalo sin archivos.»
- 27, 29, 30, 31, 36, 38, 39 y 40: aprobados.
- El aviso a administración cuando cambia una factura ya pedida: mostrámelo antes de construir.

Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-96. CBU sin confirmar, reintento del cobro y «Cobrar deuda» (respuestas del 25/12 a las 15:57)

- Fecha: 25/12/2026 (hora de Argentina, 15:57)
- Mensaje del dueño (quien: dueño), completo y como lo copió el orquestador:

```text
RESPUESTAS (25/12, tanda de las 15:57)

1. CBU SIN CONFIRMAR: cierro esa puerta. Reemplaza lo que dije antes.
- El número sale en el mail solo si está confirmado. Lo controla el servidor al enviar, no solo la pantalla.
- Si está sin confirmar o «Con problema», al enviar se elige: confirmarlo ahora, o mandar el pedido con «CBU pendiente», sin número, titular, banco ni alias. La línea «CBU sin confirmar» deja de existir en el mail.
- Confirmar pide con quién se habló, por qué medio y cuándo, por un contacto que ya teníamos. También vale un comprobante de una transferencia anterior a ese mismo CBU que el proveedor haya cobrado bien.
- Si cambia el número, vuelve a «sin confirmar».
- Si alguien cambia el CBU mientras otro envía, sale el confirmado o no sale. Nunca uno a medias. Con prueba de las dos acciones a la vez.
- Decime cómo se manda el CBU cuando se confirma después de enviar. Hoy el reenvío está en la etapa 4: si hace falta, adelantá solo eso, sin duplicar el pedido.
Mostrame los textos nuevos antes de darlos por cerrados.

2. #1422, REINTENTO CON OTRAS MARCAS. Aclarame este caso: se cobra, se corta la red antes de ver la respuesta, el cajero cambia una marca y vuelve a cobrar. ¿Cobra dos veces?
- El mismo intento con otro contenido no puede cobrar de nuevo: se rechaza y muestra el cobro que ya entró.
- Si no se sabe si el anterior entró, la pantalla lo averigua antes de dejar cobrar otra vez.
- Tiene que quedar resuelto, con prueba, antes de mergear la pantalla.

3. #1422, PRUEBAS. Confirmame que existe y pasa la de dos cajas cobrando la misma deuda a la vez. No la nombraste.

4. PANTALLA «COBRAR DEUDA». Si el importe supera lo marcado, el resto va a la deuda más vieja: mostrá antes de confirmar cuánto va a cada ticket, y que el comprobante diga lo mismo.

Esto NO es ningún «mergeá» ni autoriza migrar.
```

- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-97. Tipo vendido por noche con la migración, y delegación de textos

- Fecha: 29/12/2026 (hora de Argentina)
- Mensaje del dueño (quien: dueño), como lo copió el orquestador:

```text
Va con migración: Responder la pregunta del tipo vendido por noche: si va con la migración del hotel o en un segundo paso después /// los textos aprobalos vos: Más adelante, cuando te mande el próximo .md: textos de Auditoría, de Caja y el de la seña, y quién ve lo esperado en el arqueo ciego
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - El mensaje responde repitiendo líneas del orquestador. «Va con migración» contesta lo del tipo vendido por noche: va en la rama de integración, en la misma corrida de migración que el hotel (DEC-RES-132).
  - «los textos aprobalos vos» delega en el orquestador la aprobación de los textos de Auditoría, de Caja y el de la seña. Vale solo para esa lista, no para textos futuros.
  - Quién ve lo esperado en el arqueo ciego es un permiso y no está delegado. Queda como SUPUESTO del orquestador, pendiente del OK del dueño: nadie lo ve antes de declarar el conteo (DEC-AUD-017).
  - Con esa delegación el orquestador aprobó los textos de Auditoría de DEC-AUD-016.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-98. Respaldos del repositorio, arqueo ciego, política de penalidad y alcance de anonimizar

- Fecha: 29/12/2026 (hora de Argentina)
- Mensaje del dueño (quien: dueño), como lo copió el orquestador:

```text
Si borra los 3 respaldos / El arqueo ciego todos después se declarar? / No se donde esta pero si es política de negocio / Te estas atrasando metiendo cosas como anonimizar, etc. Es gestión interna la app. Si no se filtra nada no hace daño tener datos y estas sobredomensionando
```

- Anotaciones del orquestador y de Registro (no son palabras del dueño):
  - Responde preguntas del orquestador: borrar los 3 respaldos cifrados del repositorio público; quién ve lo esperado en el arqueo ciego; dónde está la decisión del 08/12 sobre la penalidad.
  - Arqueo ciego (DEC-AUD-017): el orquestador lee que nadie ve lo esperado antes de declarar el conteo y que quienes hoy lo ven, lo ven después. La frase está escrita como pregunta.
  - Penalidad (DEC-RES-130): configurable por hotel; de fábrica, con menos de 48 horas se retiene. Queda como política de negocio confirmada.
  - Anonimizar: el orquestador lee que no hay que sobredimensionarlo y que lo que falte construir de anonimización (vaciado de 3e parte 2, H2 y criterios del punto 6) no se construye. DEC-COM-266, DEC-COM-269 y la migración 0284 quedan. No se marcó ninguna entrada como «no se construye»: falta identificar cuáles son.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-99. Factura final menor que la seña ya facturada

- Fecha: 29/12/2026 (hora de Argentina)
- Primer mensaje del dueño (quien: dueño), como lo copió el orquestador:

```text
Que?: Responder A o B sobre la factura final menor que la seña ya facturada
```

- Después de la explicación del orquestador con un ejemplo, el dueño escribió:

```text
Pero deberia dejar. Mira si transfiere se le hace seña por menos, cancela reserva a tiempo y dice no pasa nada el monto lo uso en restaurante?
```

- Cuando el orquestador volvió a pedirle que eligiera entre A y B, el dueño contestó:

```text
Estas queriendo imponer reglas de negocio
```

- Anotaciones del orquestador (no son palabras del dueño):
  - No se decide A ni B: es política de negocio y la resuelve cada negocio en el momento. No se asienta ninguna decisión sobre esa elección.
  - Según el orquestador, sobre la seña queda firme: primero la factura final y después la nota de crédito (DEC-FIS-083); la factura final nunca se bloquea por ser menor que la seña; y la nota automática no supera a la final.
  - Queda abierto, como pregunta y no como decisión, para Fiscal y Caja: la seña que no se usa en la estadía y se aplica a otra venta, como el restaurante.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-100. El sistema no condiciona al negocio en la seña

- Fecha: 29/12/2026 (hora de Argentina)
- Mensaje del dueño (quien: dueño), como lo copió el orquestador. Incluye texto del orquestador pegado por el dueño (ver la anotación de Registro):

```text
«Eso también es imponer reglas de negocio:» y «Esta pero no me di cuenta que vos fondicionaste al negocio: Para que sepas qué sigue firme: primero la factura final y después la nota de la seña (DEC-FIS-083), el cobro de señas solo cuando estén 4a y 4b juntas, y el botón de «Facturar la seña» desde Pendientes.,/// idem: «El cobro de señas solo cuando estén 4a y 4b juntas» sí es tuyo textual: «Nunca 4a sola… el cobro de señas en el sistema se habilita en un cliente recién cuando están los dos». /// Idem: El botón de “Facturar la seña” desde Pendientes» es una propuesta de Fiscal que yo acepté.»
```

- Anotaciones del orquestador (no son palabras del dueño):
  - El orquestador lee que el dueño no quiere que el sistema condicione al negocio con el orden factura final y después nota, con 4a y 4b juntas como condición para habilitar el cobro de señas, ni con «Facturar la seña» como camino único: serían recomendaciones. La seña se habilitaría con la perilla por cliente y la nota de crédito automática (4b) se sacaría salvo que el dueño la pida (DEC-FIS-091, pendiente del OK del dueño). No se edita ninguna acta anterior.
- Anotaciones de Registro (no son palabras del dueño):
  - El orquestador confirmó que lo que sigue a «Para que sepas qué sigue firme» y a cada «idem» es texto suyo, pegado por el dueño. Las palabras del dueño son solo las frases que lo introducen: «Eso también es imponer reglas de negocio», «Esta pero no me di cuenta que vos fondicionaste al negocio» e «idem».
  - El dueño no dijo que se saque la nota de crédito automática: fue una deducción del orquestador. La 4b queda pendiente, sin construir, hasta que el dueño diga si el sistema la propone armada o solo avisa.
  - «Nunca 4a sola» es una decisión del dueño (A-94, punto 1) y sigue asentada en DEC-FIS-083 mientras no confirme el cambio.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-101. La factura de la estadía sale por el saldo pendiente

- Fecha: 29/12/2026 (hora de Argentina)
- Mensaje del dueño (quien: dueño), como lo copió el orquestador:

```text
Es que el saldo q facturarle debe salir del saldo de la estadia si ya hay una parte facturada solo queda 1 pendiente esa parte no te entiendo como la hiciste mal para no darte cuenta
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Contesta la pregunta sobre si el sistema propone la nota de crédito de la seña ya armada: queda sin objeto.
  - La factura de la estadía sale por el saldo pendiente (total menos lo ya facturado, incluida la factura de la seña): no se factura dos veces, y en el camino normal no hay nota de crédito automática ni propuesta (DEC-FIS-091, pendiente del OK del dueño). En DEC-FIS-083 queda en revisión «primero la final y después la nota»; 4a y 4b juntas sigue como recomendación.
  - El cálculo (por noche o por importe) lo diseña Fiscal y viene después.
  - Puntos pendientes para consultar al contador, anotados por el orquestador: cómo mostrar en la factura el descuento de la seña; y la seña emitida a otro receptor o con otra letra que la factura final.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-102. La seña y la factura de cierre ya estaban resueltas

- Fecha: 29/12/2026 (hora de Argentina)
- Mensaje del dueño (quien: dueño), como lo copió el orquestador:

```text
Todo eso que qhora dimos vuelta ya lo habiamos resuelto. De hecho hay maquetas que declaraban el anticipo recibido y lo restaban a la factura que cerraba la reserva...
```

- Anotaciones de Registro (no son palabras del dueño):
  - Esta acta no cambia ninguna decisión: queda pendiente la lista de choques entre lo asentado y lo resuelto el 20/11, para que el dueño la mire.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-103. Respuestas del dueño a «Choques 20/11 vs. 29/12»

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), completa y como la copió el orquestador:

```text
RESPUESTAS A «CHOQUES 20/11 VS. 29/12» (29/12). Regla general: vale lo del 20/11, salvo donde acá dice otra cosa. Esto corrige los puntos 1 y 12 de mis respuestas de esta mañana en lo que se contradigan.
RESUMEN: 1 sí · 2 sí · 3 sí, con una precisión · 4 sí · 5 sí, como la maqueta · 6 sí, falta definir de qué factura se descuenta la seña · 7 textos aprobados con dos cambios; recepción sí puede confirmar lo que propone la política · 8 sí a preparar el PR, sin mergear.
1. Sí. El sistema ofrece facturar la seña al cobrarla. Si no se factura, queda en «Pendientes» como «Seña sin facturar» y no bloquea nada. «Se factura al cobrarla» es lo que pide la norma para una seña a cuenta del precio, no una traba del sistema. El pendiente muestra la fecha del cobro.
2. Sí. Recibo y factura se ofrecen siempre y son independientes: se puede emitir uno, los dos o ninguno. El recibo no saca la seña de «Seña sin facturar», salvo que se haya tomado como depósito en garantía. El recibo imprimible va después de migrar. No puede parecer una factura. Si la seña se cobró dos veces por doble clic, no hay dos cobros ni dos recibos.
3. Sí: una perilla por cliente, la enciende el negocio, y ninguna modalidad se bloquea. Retiro la condición de esta mañana sobre el COBRO de señas. Una precisión, que no es una regla del negocio sino no entregar algo a medias: el botón «Emitir factura» de la seña aparece cuando la factura final ya sabe descontarla. Si no, el IVA se declara dos veces. Hasta entonces se puede cobrar la seña, y queda «Seña sin facturar». Si la seña se facturó por fuera (en ARCA), se puede anotar esa factura. Mientras la final no sepa descontarla, avisa antes de emitir: «Esta estadía tiene una seña ya facturada de {importe}. Si facturás el total, el IVA se declara dos veces.»
4. Sí, vale el saldo. «Primero la final y después la nota» queda sin efecto. También quedan sin efecto, del 25/12: el PR 4b como nota de crédito automática: pasa a ser «la final descuenta la seña facturada»; la última frase del texto 14 («Al facturar, el sistema emite la nota de crédito de la seña»); el aviso de nota de la seña pendiente a fin de mes. La nota queda para devoluciones y errores: la decide una persona y el sistema la arma, por no más que lo facturado. Sigue la prueba de que no baje la deuda de otra venta. Casos que tienen que estar resueltos y probados: Seña facturada igual al total: no hay factura final, porque no se emite por $ 0. La estadía figura como facturada. Seña facturada mayor que el total: nota de crédito por la diferencia, y esa plata se devuelve o queda a favor. Una parte de las señas facturada y otra no: se descuenta de la final solo la facturada. La otra es un pago previo. La seña baja lo que falta pagar desde que se cobra, esté facturada o no. Seña facturada en B y estadía que lleva factura T: avisa antes de emitir y no lo resuelve solo. Decime qué propone Fiscal.
5. Sí, como la maqueta v3: «Anticipo recibido (factura N° …)» en negativo, solo de presentación. Reemplaza el texto de saldo que yo había puesto el 25/12. El total impreso, el neto y el IVA son exactamente los que autorizó ARCA, en A y en B. Si hay varias señas facturadas, un renglón por cada una. La seña con solo recibo no va como renglón negativo: es un pago, no cambia el total de la factura.
6. Sí, vale lo posterior: se puede facturar de a partes. Al cerrar la cuenta, lo que quede sin facturar va a «Pendientes de facturar». Una noche o un consumo está en una sola factura vigente. Lo garantiza la base. Falta definir de qué factura se descuenta la seña. Propuesta: el sistema la descuenta de la primera factura que se emita a quien pagó la seña, hasta donde alcance, y lo que sobre pasa a la siguiente. Quien factura lo ve y lo puede cambiar. La seña facturada no se descuenta dos veces, con doble clic ni con dos personas facturando a la vez. Si la factura que la descontó se anula, la seña vuelve a estar disponible para descontar.
7. Plan: sí, después de migrar. Textos: Título: «Seña de la reserva cancelada». «Devolver», «Retener», «Pendiente de resolver» y «Devuelto»: sí. CAMBIAR «Dejar a favor» por «Dejar a favor del cliente». Solo aparece si el cliente está identificado. CAMBIAR «Propuesto según la política» por «Propuesto según la política del hotel». Los apruebo yo, no los aprueba el orquestador. Si aparece otro texto, me lo pasás. Permisos: Recepción SÍ puede confirmar lo que propone la política: la regla ya la fijó el hotel y el huésped está esperando. Para devolver plata hace falta, además, el permiso de devoluciones que ya existe. CAMBIAR la propuesta pide un permiso propio y delegable. De fábrica, gerencia y administración, con motivo y registro. Quien no lo tiene y necesita algo distinto la deja «Pendiente de resolver», y va a «Para resolver». Reglas: SIN DECIDIR, no lo construyas como regla: si se aplica la política vigente al reservar o la del día en que se cancela. Mostrame las dos opciones con un ejemplo. Las 48 horas se cuentan hasta la hora de entrada del hotel, en hora de Argentina. Retenido + devuelto + a favor + pendiente = seña cobrada, siempre.
8. Sí, prepará el PR de `CLAUDE.md` y pasame el texto completo. No lo mergees: eso espera mi confirmación aparte. Que diga, corto: antes de proponer una regla, buscar si ya la decidí y citar fecha y fuente; separar siempre «lo decidió el dueño» de «supuesto» o «recomendación»; si dos decisiones se contradicen, vale la última SOLO si yo sabía que cambiaba la anterior. Si no está claro, preguntarme con las dos citas, como hiciste en esta hoja; que una regla de la norma no se convierte sola en un bloqueo del sistema. La sesión no decide por el negocio: si falta una regla de negocio, la pregunta con opciones y no la construye. Lo técnico (que no se duplique plata, permisos en el servidor, datos separados por empresa) sí lo resuelve sola; un supuesto no pasa a ser decisión porque nadie lo contestó.
```

- Anotaciones de Registro (no son palabras del dueño):
  - Contesta la lista de choques entre lo anotado el 20/11/2026 (repo de documentos, `11-especificaciones/decisiones-del-dueno-2026-11.md`), la maqueta `maqueta-reservas-v3.html` y lo asentado el 25/12 y el 29/12.
  - La precisión del punto 3 (cuándo aparece «Emitir factura») el dueño la presenta como «no entregar algo a medias», no como regla del negocio.
  - Quedan SIN DECIDIR: de qué factura se descuenta la seña (punto 6: hay una propuesta suya) y qué política de retención se aplica (punto 7).
  - Textos que quedan sin objeto, según confirmó Fiscal y lo transmitió el orquestador (29/12): «Seña ya facturada en (factura)» y «Hay una seña facturada de (importe) sin acreditar.», porque la factura final lleva el renglón «Anticipo recibido (factura N° …)» y ya no se acredita. Tampoco se usa «Facturar la seña»: el botón dice «Emitir factura» (punto 3).
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-104. Seña y otro pagador, política de cancelación y penalidad

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal y sin corregir su escritura, como la copió el orquestador:

```text
La 1. No we que caso seria.by el sistemanno ve quien oaga a menos q alguien le "diga"
2. La política de cancelación % hasta. Y u. Texyo armado por ejemplo: Políticas de cancelación
•	15 o más días antes de la fecha de ingreso: devolución del 70% importe del depositado. O el monto depositado podrá ser utilizado como crédito para una futura reserva, siempre quedando la tarifa sujeta a modificación.
•	Entre 4 y 15 días antes de la fecha de ingreso: devolución del 0 % del importe depositado. El monto depositado podrá ser utilizado como crédito para una futura reserva, siempre quedando la tarifa sujeta a modificación.
•	3 días previos de aviso: Se perderá el monto depositado.
3. Asi
4.no entiendo el caso
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a la hoja `respuestas-que-necesito-2026-12-29-c`: punto 1, de qué factura se descuenta la seña («si la seña se pagó a nombre de otra persona o empresa que la que se factura»); punto 2, política de retención vigente al reservar o al cancelar; punto 3, lo retenido como cargo «penalidad» (supuesto técnico suyo del 21/12); punto 4, botones Descartar y Reintentar del comprobante.
  - INTERPRETACIÓN, no decisión: (1) no existe el caso «otro pagador», porque el sistema no sabe quién pagó salvo que alguien se lo diga; sobre «primera factura de la estadía» no contestó. (2) La política de cancelación es por tramos de días antes de la entrada con porcentaje de devolución, y un texto que escribe el hotel (el ejemplo es del dueño); no contestó si rige la del día de reservar o la del día de cancelar. (3) «Asi» confirma lo retenido como cargo «penalidad». (4) Queda SIN DECIDIR; el orquestador se lo explica de nuevo.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-105. Política de cancelación vigente al reservar; comprobantes en conflicto

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal y sin corregir, como la copió el orquestador:

```text
2. Rige la política con la cual se reservo
4. Son 2 pasos distintos, no es mas facil q lo de qrca vaya por un lado y luego(de confirmador) vaya lo otro?
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a los puntos 2 y 4 de la hoja `respuestas-que-necesito-2026-12-29-c`.
  - Punto 2, decisión: rige la política vigente al reservar.
  - Punto 4: no es decisión, es una pregunta o propuesta del dueño sobre los botones Descartar y Reintentar de los comprobantes en conflicto. Queda SIN DECIDIR; la resuelve el orquestador con Fiscal y M1. No cambia D-30 ni el tope de las notas de crédito.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-106. Comprobante en conflicto y reservas al migrar

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal y sin corregir, como la copió el orquestador:

```text
2. No hay reservas. 1. Ok A. Igual no es mas fácil 1ue el sistema vea si arca responde qntes de mandae que solo mandary luego ver?
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a la hoja `respuestas-que-necesito-2026-12-29-d`: punto 1, cómo se resuelve un comprobante en CONFLICTO (opción A: resincronizar y reintentar solo con el número siguiente, sin confirmación humana en los casos claros); punto 2, qué política de cancelación rige para las reservas que ya existen al migrar sin política guardada.
  - Punto 1, decisión: aprobada la opción A. Los casos que siguen yendo a una persona son de Fiscal, no del dueño: posible duplicado propio, segundo conflicto, rechazo del reintento, último número menor que el nuestro y descartar.
  - Punto 2, INTERPRETACIÓN: «No hay reservas» quiere decir que al migrar no hay reservas previas; la regla para reservas sin política queda SIN OBJETO.
  - La pregunta sobre ver si ARCA responde antes de mandar no es decisión: queda SIN DECIDIR hasta que conteste Fiscal.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-107. Punto de venta exclusivo y conflicto de numeración

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal y sin corregir, como la copió el orquestador:

```text
Sí, ese punto de venta es solo de este sistema / Y si hay otro sistema ko de que emitan al mismo tiempo es poco probable...
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a su pregunta sobre si otro sistema o persona emite con el mismo punto de venta (el conflicto de numeración con ARCA solo aparece así).
  - INTERPRETACIÓN, no decisión: (1) el punto de venta es exclusivo de este sistema; (2) el conflicto es muy improbable, así que la resincronización automática (DEC-FIS-095) y la consulta previa a ARCA quedan en espera y se retoman si aparece un conflicto real; los botones Descartar y Reintentar en pantalla tampoco se construyen.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-108. Negocio vs aplicación, mergeo de #1512 y de qué factura se descuenta la seña

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal, como la copió el orquestador:

```text
Sí a las tres, mergeá #1512
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a tres preguntas que le puso en el chat: (1) si queda así la aclaración de «Negocio vs aplicación» (se diseña flexible solo si la aplicación permite cualquiera de las opciones sin imponer ninguna; si impone una, se pregunta); (2) confirmar el mergeo de #1512 (PR de `CLAUDE.md`, regla «Quién decide»); (3) si la seña se descuenta de la primera factura que se emita de la estadía, hasta donde alcance, lo que sobre pasa a la siguiente, y quien factura lo ve y lo puede cambiar.
  - Decisión: sí a las tres.
- El «mergeá» vale solo para #1512. No autoriza migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-109. Textos del rechazo por tope de notas de crédito

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal y sin corregir, como la copió el orquestador:

```text
Apruebi los 2 textos pero de nuevo el segundo texto me parece sobredomiensionar
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a dos textos que le propuso para el rechazo de la nota de crédito que supera el tope: (1) sin nada en trámite, «La nota no puede superar lo que falta acreditar de la factura: {importe}.»; (2) con una en trámite, «Hay una nota de crédito de {importe} en trámite en ARCA. Esperá a que se resuelva o bajá el importe de esta nota.»
  - INTERPRETACIÓN, no decisión: (1) queda aprobado; (2) queda aprobada la parte ya vigente, «Hay una nota de crédito de {importe} en trámite en ARCA.», y la frase agregada se saca por sobredimensionada (SUPUESTO del orquestador, reversible).
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-110. Informe de anulaciones: marca en «Mesa o ticket» y cuenta mostrada

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal, como la copió el orquestador:

```text
Sí, dejalo como está
```

- Anotaciones del orquestador (no son palabras del dueño):
  - Responde a si la marca del informe de anulaciones (#1514) queda en la columna «Mesa o ticket» y si una cuenta sigue contando como «mostrada» igual que hoy aunque la impresión falle («No hay impresoras»).
  - INTERPRETACIÓN, no decisión: sí a las dos; no se cambia el registro de «mostrada».
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-111. Respuestas a la auditoría, parte 2: facturación

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño): texto completo del archivo que adjuntó, como lo copió el orquestador.

```text
RESPUESTAS A LA AUDITORÍA, PARTE 2: FACTURACIÓN (29/12)

Criterio: si una regla la propuso la sesión u otro asistente y choca con algo que dije yo con mis palabras, vale lo mío. El sistema avisa y el negocio decide, salvo que se duplique plata, se mezclen empresas, se salteen permisos o la norma lo prohíba.

RESUMEN
D1 b · D2 encendida · D3 construir, con un cambio · D4 construir · D5 varias facturas · D6 tope por ahora · C6 dejarla · C17 sumar servicios · seña mal cargada: B · resto de C: como recomienda Auditoría, salvo C1, C4, C9, C10 y C16, que van abajo.

GRUPO D

D1. (b) Botón «Resincronizar» en el Detalle, para el gerente y delegable. Va antes de que el hotel facture por el sistema, porque no lleva migración.
- Lo que dije en A-107 (que es poco probable) no era un pedido de no construirlo.
- Antes de resincronizar, consulta en ARCA el comprobante de ese número. Si es nuestro, lo registra; no emite otro.
- Reintentar y descartar también tienen que tener pantalla (C4). No se descarta sin la respuesta de ARCA de que no lo autorizó.
- El mensaje de quien está facturando dice qué pasó y a quién pedírselo.
- Doble clic o dos personas a la vez: un solo comprobante.

D2. ENCENDIDA de fábrica, como dije el 14/11. El gerente la puede apagar desde su configuración, sin pasar por la plataforma. En las empresas que ya existen no cambia sola: listámelas y decido.
- La hoja del 26/11 decía «Sí (todo nace cerrado)» y no avisaba que cambiaba lo del 14/11.
- Faltan en tu auditoría dos cosas de esas mismas hojas del 26/11: DEC-1243 condiciona encenderla a que «pendientes de facturar» incluya lo facturable sin cobrar, y P-3 aceptó un chequeo de esas condiciones. Lo de DEC-1243 se resuelve antes de encenderla. Decime si ya está hecho.
- C16, quién: quien ya factura, como el 14/11 (Q-C). Queda sin efecto «solo gerente y administrador», que figura en DEC-1241 y en mis respuestas del 25/12 (plan C). Las cuentas cerradas sin cobrar siguen siendo de gerente y administrador.

D3. Construir: la factura propone el cliente de la venta o de la estadía, y quien factura lo ve y lo puede cambiar. En la estadía, antes de que el hotel la use.
- CAMBIA A-79 p.5, que impedía sacar el cliente. Si se saca, avisa y deja seguir: «Esta venta es de {cliente}. ¿La facturás sin nombre?», y queda registrado quién lo hizo.
- Se traba solo donde la norma obliga a identificarlo: desde el tope vigente, y exento o no alcanzado.
- El tope se mira sobre el total de la operación (toda la estadía), no factura por factura. Si se factura de a partes, se identifica al cliente en todas.

D4. Construir lo ya definido, antes de que el hotel use la pantalla: un solo aviso, «Emitir B» y «Se emitió la T», sin motivo obligatorio y apagable por el gerente.

D5. Vale lo del 14/11: un ticket se puede facturar por partes a distintos clientes.
- Lo que sigue firme: la suma de las facturas vigentes no supera el ticket, y el mismo renglón o importe no se factura dos veces, tampoco con dos personas a la vez.
- Va después de migrar. Pasame el plan y si se parte por renglón, por importe o de las dos formas. No lo construyas todavía.
- Mientras tanto, la salida es dividir la cuenta antes de cobrar. Decime si hay algún caso que eso no resuelve.

D6. Dejar el tope de #1511 POR AHORA, y por este motivo: si se acredita de más, hoy no hay cómo corregirlo, porque la nota de débito no tiene pantalla.
- Cuando exista la nota de débito, vuelve lo que dije tres veces, «sin tope»: avisa con los números y deja seguir.
- El doble clic y dos personas a la vez nunca generan dos notas.
- Devolver plata es otra cuenta: ahí el tope es lo cobrado y no cambia.

GRUPO C
- C1. Construir la nota de débito después de migrar, y es la que sigue en prioridad: sin ella, una nota de crédito mal hecha no tiene arreglo.
- C6. Dejarla: el operador puede hacer notas de crédito y cada empresa se lo puede quitar. Una nota sola no saca plata de la caja. Sus notas salen en «Para revisar» y en el resumen diario.
- C9. Una nota en conflicto no puede ocupar el tope para siempre: se libera al resolverla con D1.
- C10. No alcanza con dejarla. Yo decidí que deja cargo (CCL-021), así que apagada contradice eso y va en D. La fecha de corte es un paso obligatorio del alta de cada cliente. Si falta, la pantalla lo dice al emitir: «Esta factura no suma deuda en la cuenta del cliente.» Decime cómo está hoy el hotel.
- C11. Mostrame dos ejemplos, una A y una B, con dos noches de distinto precio y consumos.
- C15. Dejarla. Sigue pendiente del contador.
- C17. Sumar servicios a la factura a mano. Si lleva migración, después de migrar. Decime también si conviene permitir descuento.
- C2, C3, C5, C7, C8, C12, C13 y C14: como recomendás.

GRUPO E, dos que no son técnicas como están escritas
- E5, «Total facturado = cobrado»: no puede valer siempre. Con facturar antes de cobrar, factura por partes o señas, los dos números difieren. Decime dónde se exige y a quién traba. La regla técnica es que la factura coincida con lo que se está facturando, al centavo.
- E4, «un cargo en una sola factura»: para tickets cambia con D5.

GRUPO A2
- 1. Queda el bloqueo de la noche facturada, pero tiene que tener salida: el mensaje ya aprobado, a quién pedírselo, y poder acreditar solo esa noche sin anular toda la factura. Decime si hoy se puede.
- 4. Quedó reemplazada por A-91: se elige qué noches facturar. Lo que no se factura queda en «Pendientes de facturar», con la noche y el motivo.
- 5. Ver D3: el tope es por operación.
- 14. Sigue en «hoy». El plazo de pago del cliente se agrega como dato después de migrar.
- 2, 3, 6 a 13 y 15: quedan. En la 3, falta construir la salida.

SEÑA MAL CARGADA (actualización de la parte 1)
B. Sin el permiso de cobranza a cuenta. Vale A-87, que es lo específico de señas: caja de ese cobro abierta y permiso de devolver. A-94 p.10 no agrega nada distinto para las señas. Si un hotel quiere que recepción pueda, le da el permiso.

LO APROBADO Y NO CONSTRUIDO
Antes de que el hotel facture estadías: 1, 4, 5 y 8. El 7 (señas), cuando el negocio encienda facturar señas. El resto, después de migrar.
El punto 1 (0302) lleva migración: decime si obliga a repetir el ensayo y el respaldo, y cuánto atrasa. Lo pedí antes de migrar; si atrasa, me lo volvés a preguntar con ese dato.

MÉTODO
- Pasame aparte la parte 1. Las actas A-69, A-76, A-78, A-79, A-94 y A-103 salieron de respuestas que me redactó otro asistente y yo mandé: van en A2, no en A1.
- Seguí con Caja y Ventas con el mismo formato.

Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - Los grupos y números (D1 a D6, C1 a C17, E4, E5, A2) remiten a una lista de la auditoría que no está en el repositorio: lo que se contesta «como recomendás» o «quedan» no lleva decisión acá.
  - Por lo que dice en MÉTODO, las actas A-69, A-76, A-78, A-79, A-94 y A-103 contestan textos que le redactó otro asistente: la idea de esas actas no se toma como propuesta por el dueño, sino como aprobada.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-112. Respuestas a las 28 preguntas de la auditoría: Reservas, facturación y Caja

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño): texto de su archivo adjunto, como lo copió el orquestador.

```text
RESPUESTAS A LAS 28 PREGUNTAS DE LA AUDITORÍA (29/12)
1 a · 2 a · 3 a · 4 a · 5 a y b · 6 a · 7 b · 8 a · 9 a · 10 a · 11 a · 12 b · 13 a · 14 a · 15 ya decidida · 16 a · 17 a · 18 a · 19 a · 20 a · 21 a · 22 a · 23 una parte · 24 a · 25 a · 26 a · 27 b · 28 b
RESERVAS Y SEÑAS
1. a. El gerente, desde la configuración.
2. a. Busca o crea la ficha ahí mismo, con lo mínimo y sin exigir documento. Mientras no esté, b.
3. a. Es lo del 08/12 (QH-16: la devolución va antes). No es una traba al negocio: si se cancela y la seña no queda en ningún lado, se pierde el rastro de la plata.
4. a. Antes de las 04:00, si el huésped avisa que no viene, se usa «Cancelar», que no espera a nadie.
5. Las dos, según el caso: - confirmación antes, siempre; - recepción puede deshacer lo suyo en la misma jornada si después no pasó nada: sin cargos, cobros, factura ni habitación ocupada o vendida a otro; - si ya pasó algo, gerencia o administración, con motivo (QH-10). Es un registro nuevo, no borra el anterior.
6. a. Muestra lo que falta pagar, avisa y deja salir. El saldo queda guardado y en «Para resolver».
7. b. Vale A-108, que es posterior: recepción cancela y confirma lo que propone la política del hotel. Si hace falta otra cosa y no tiene permiso, la seña queda «pendiente de resolver». Reemplaza en esto a DEC-RES-007.
8. a. Con la estadía cerrada también se puede corregir un dato de la misma persona, con registro. La factura ya emitida no cambia.
9. a. El aviso, ahora. El país, después de migrar.
10. a. Después de migrar. Ya lo había aceptado el 25/12: si el alojamiento lo paga una empresa o agencia, los consumos van a la cuenta del huésped. Mientras tanto, que el aviso diga la salida: cobrar el consumo en el momento.
11. a. No cancela ni mueve ninguna reserva sola. Las afectadas quedan en «Para resolver» hasta reubicarlas.
12. b por ahora: la primera entrega es solo el hotel (P1, 08/12). D-14 sigue en pie para después.
13. a, y se configura por hotel. Figura «sin contestar», pero lo contesté el 08/12 (QH-19): toda la estadía, y el hotel lo puede cambiar.
14. a. Sacarlo. Son mis palabras de A-85.
FACTURACIÓN
16. a. Avisa y deja facturar el resto; esa noche queda en «Pendientes de facturar». Lo que nunca hace es emitirla con un IVA que no corresponde. La solución de fondo sigue siendo un renglón por cada IVA.
17. a.
18. a. El automático y el botón consultan primero en ARCA y usan la misma clave: nunca dos comprobantes.
CAJA
19. a. También lo contesté el 26/11 (Q-D3): avisar y dejar constancia. CAJ-103 queda sin efecto.
20. a. Se guarda la hora real y la jornada a la que va. El aviso antes de cerrar dice qué mesas y ventas quedan sin cobrar.
21. a, pero por SUCURSAL. Contradice lo del 08/12 (QH-15): un solo corte a las 04:00 por sucursal, para hotel y restaurante. El hotel arranca en 04:00. - El cambio rige desde la jornada siguiente y no mueve nada ya registrado. - La fecha de las facturas sigue siendo la del calendario. - Decime si conviene antes de que el hotel empiece a usar la caja y si lleva migración.
22. a. Muestra las mesas abiertas. Lo que se cobre después entra en la caja que esté abierta en ese momento.
23. Una parte: - se queda: cerrar el día y cancelar un cierre propio; - se le quita de fábrica, y es delegable: cerrar la caja de otro, cancelar el cierre de otro y corregir el medio de un cobro ajeno; - corregir el medio de un cobro propio en efectivo: segundo usuario, como ya contesté hoy (punto 20 de la hoja de 29). Si no hay nadie, se hace igual y va a «Para revisar». A las empresas que ya existen no se les cambia nada sin mostrarme la lista.
24. a.
25. a, después de migrar y con un plan antes. La plata sale de la caja donde se devuelve, y la devolución nombra la venta y la sucursal original. No se devuelve dos veces entre dos sucursales.
26. a. Avisa cuánto se pasa, deja seguir y va a «Para revisar». Cada empresa puede elegir que pida aprobación. Límite en cero sigue pidiendo aprobación, como ya estaba (DEC-1221).
27. b. Es lo del 08/12: el operador anula solo lo suyo, en el día y con motivo. Con la caja de ese ingreso todavía abierta y si no se aplicó a nada. Las señas siguen por la opción B: permiso de devolver.
EL RESTO
28. b. Facturación ya la contesté en la parte 2. De Reservas y Caja, pasame solo las que bloquean, obligan a algo o limitan quién puede, con qué hacen hoy y quién las propuso. Las demás, dejalas y decime cuántas son.
ORDEN: nada de esto atrasa la migración. Lo que lleve migración va después, salvo que me muestres por qué conviene antes. Decime cuáles hacen falta antes de que el hotel empiece a usar cada módulo.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - El orquestador mandó después los enunciados de la hoja (abajo, texto suyo). Las respuestas 6, 7, 8, 10, 16, 18 a 23 y 25 a 27 se asentaron con lo que dice el texto del dueño; 15 ya estaba decidida y 28 es un pedido de trabajo.
  - Según el orquestador, la pregunta 19 decía «una salida o devolución que deje el efectivo bajo cero». Si los ajustes y el piso por sesión también pasan a avisar queda a confirmar (DEC-CAJ-162).
  - Según el orquestador: en 27, para ese caso reemplaza DEC-CAJ-143; en 10, DEC-RES-111 sigue vigente hasta después de migrar; en 21, de QH-15 cae que el corte sea fijo.
  - Enunciados del orquestador (no son palabras del dueño):

```text
1) ¿Quién enciende «Cobro de señas»? a) el negocio desde su configuración (A-103 p.3); b) la plataforma, como en #1515.
2) Cobrar una seña sin cliente vinculado (hoy el botón no aparece): a) el cobro busca o crea la ficha (A-69 p.5); b) el botón aparece y dice por qué no se puede; c) como está.
3) Cancelar o «no vino» con seña (hoy no toca la seña; no existe «pendiente de resolver» ni devolución, A-94 p.12): a) no se enciende el cobro de señas hasta tener «pendiente de resolver» y la devolución; b) se enciende igual y se resuelve a mano.
4) «No se presentó» (hoy cualquier rol, desde las 00:00 del día de entrada): a) desde las 04:00 del día siguiente, antes solo gerencia (08/12, DEC-RES-013); b) como está, avisando.
5) Un toque equivocado (entrada, salida, no vino, cancelar) no se revierte: a) gerencia o administración, con motivo, misma jornada (08/12, QH-10); b) recepción, con confirmación antes y «deshacer»; c) como está.
9) Huésped con pasaporte (hoy no crea ficha y no avisa; falta el país): a) agregar el país a la estadía (migración) y mientras un aviso; b) solo el aviso.
11) Bloquear una habitación con reservas (hoy se rechaza): a) permitirlo con la lista de reservas afectadas (D-6); b) como está.
12) Tarifa (hoy solo por habitación y noche): a) construir también por persona, salida, turno y mes (D-14); b) solo habitación y noche por ahora.
13) «No se presentó» en varias noches (QH-19): a) toda la estadía; b) solo la primera noche.
14) Candado que impide encender Reservas sin política de salida anticipada (A-85: «queda a criterio del negocio… modificar a mano los saldos»): a) sacarlo; b) dejarlo.
17) La factura de estadía espera entera (A-76, redactada por otro asistente): a) avisa que falta pasar una noche y deja facturar lo elegido (A-91); b) traba como está.
24) Arqueo (hoy el efectivo se cuenta billete por billete): a) también se puede cargar el total, configurable; b) como está.
```

- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-113. Respuestas a la auditoría de Ventas, preguntas 29 a 44

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), como la copió el orquestador:

```text
RESPUESTAS A LA AUDITORÍA DE VENTAS, 29 A 44 (29/12)
29 a · 30 a · 31 b · 32 a · 33 a · 34 a · 35 a · 36 a · 37 a · 38 a · 39 a · 40 a · 41 a · 42 a · 43 a · 44 solo algunas
CON EL CLIENTE DELANTE
29. a. Con una sola caja abierta no pregunta nada. Con dos, se elige. Si es de la jornada anterior, avisa antes de cobrar en qué caja entra (ya definido el 25/12). El servidor controla que la persona pueda usar esa caja.
30. a. Pasame los textos. Si falta un permiso, dice cuál y a quién pedírselo.
31. b. Después de migrar, como quedó el 17/11. Es lo primero de Ventas después de la migración, junto con la 32.
32. a. Las dos formas, en la mesa y en el cobro, como el 14/11. La suma de las partes da exacta. Venta rápida también, si no agranda mucho el trabajo: decime cuánto.
33. a. Queda registrada como cerrada en $ 0, con quién y cuándo. El stock se descuenta una sola vez. Si la cuenta ya se le mostró al cliente con importe, sigue lo definido el 25/12: pide autorización.
34. a. Como el 14/11: gerente y administrador, delegable. - Tope: lo carga cada empresa. De fábrica viene vacío y no inventa un número. Si está vacío, no limita. - AHORA, sin esperar la pantalla: que el servidor deje de aceptarlo del operador. Hoy contradice lo que decidí. Si no lleva migración, va en un PR chico aparte.
35. a. Puede pagar, no puede tomar deuda nueva. Al cobrarle no se lo reactiva.
36. a. Al volver se cancela el cierre y se puede cobrar. Lo que ya se haya contado queda registrado, para que salir y volver a entrar no sirva para ver la diferencia y corregir el conteo.
37. a.
38. a. El envío dudoso queda aparte, marcado «Sin confirmar», y se puede seguir vendiendo. - Esa misma venta no se vuelve a cobrar hasta saber si entró, o hasta descartar el envío en el servidor (28/12, punto C). - Recargar o cambiar de pantalla no lo pierde.
39. a. Se devuelve solo lo que falta. Todo lo devuelto, por todos los medios, nunca supera lo cobrado. Si tiene factura, queda la nota de crédito pendiente.
PLATA Y CONTROL
40. a. Vale lo del 19/11. Solo el efectivo mueve el conteo de la caja; lo demás queda registrado con su medio.
41. a. Como el 14/11.
42. a. Con DNI alcanza; pasaporte o documento extranjero, también. El CUIT se pide solo cuando la factura lo necesita. Sigue siendo solo para clientes habilitados. Lleva migración: después de migrar.
43. a. Con motivo y registro nuevo. Quién puede: lo que contesté en la 23. Lleva migración: después de migrar. Mientras tanto, se anula el cobro y se rehace, si hoy se puede: confirmame.
44. Una por una, pero solo estas. Las otras cinco quedan como están: anular exige motivo; cuenta corriente solo a habilitados; topes de mesas, sillas y cantidad; no se anula un ticket con factura vigente; venta rápida sin comanda. - El día no se cierra con cuentas abiertas: choca con lo que contesté en la 20 y la 22. Tiene que avisar y dejar cerrar. Lo que quede abierto se ve al día siguiente. - Comensales obligatorios para abrir mesa: ¿quién lo pidió? Me inclino por proponer un número que se pueda cambiar. - Tickets del día solo hoy: ¿cómo busco uno de ayer con el cliente enfrente? - Ticket solo se anula entero: ¿qué se hace hoy si sobra un solo plato? - Combos con IVA mixto rechazados: ¿el rechazo es al armar el combo o al vender? Con el cliente enfrente no puede trabar.
EL SCRIPT DE ACTIVAR MÓDULOS
No se corre con «todo» sobre ninguna empresa que ya exista. Corregilo: en una empresa existente, primero muestra qué cambiaría y no toca nada hasta confirmarlo. Las perillas de negocio, como «facturar antes de cobrar», quedan fuera de «todo».
ORDEN
Nada de esto atrasa la migración del hotel. Antes puede entrar solo lo que no lleve migración, sirva por sí solo y no obligue a repetir el ensayo. Pasame cuáles cumplen: creo que 30, 34 (el servidor), 35, 36 y 37, pero verificalo.
PENDIENTE DE LAS AUDITORÍAS
Faltan Pagos, Compras y Stock, con el mismo formato.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - En el punto 44 lo que el dueño pregunta sobre comensales, tickets de otro día, anular un solo plato y combos con IVA mixto no es decisión: queda SIN DECIDIR. Lo mismo el número de comensales propuesto («me inclino»).
  - El punto de ORDEN es una prioridad de trabajo: no lleva decisión.
  - Enunciados resumidos por el orquestador (no son palabras del dueño):

```text
29 dos cajas abiertas/caja de jornada anterior (a: elegir la caja al cobrar; b: mensaje);
30 mensajes sin salida (a: un texto por caso);
31 cobrar en partes (a antes de migrar; b después);
32 dividir cuenta (a: dos formas en mesa y cobro; b: como está);
33 mesa en $0 (a: permitir cerrar con aviso);
34 precio abierto (a: como 14/11 con tope configurable; b: no construirlo);
35 cliente de baja que debe (a: permitir cobrarle);
36 salir de «Contar» (a: cancelar el cierre al volver);
37 día en cierre apaga productos (a: dejar armar la cuenta);
38 cobro sin confirmar congela mostrador (a: permitir venta nueva);
39 devolución parcial por otro medio (a: devolver el resto por el medio que se elija);
40 «salida de dinero» solo efectivo (a: todos los medios / b solo efectivo);
41 cortesía a $0 (a: motivo opcional de la lista);
42 cuenta corriente exige CUIT (a: permitir DNI);
43 corregir medio con jornada abierta (a: sí, con motivo; migración);
44 las diez reglas restantes (a: dejarlas; b: pasar una por una).
```

- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-114. Comensales, tickets de otros días, anular un plato y combos con IVA distinto

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), como la copió el orquestador:

```text
RESPUESTAS 45 A 48 (29/12)
45. a, con un cambio: no es obligatorio y no propone 1. Queda «Sin cargar» y se puede completar en cualquier momento, hasta cobrar. - Las mesas sin cargar no cuentan como una persona: en los informes van aparte («{n} mesas sin comensales cargados») y no entran en el promedio por cubierto ni en la rotación. - Si alguna empresa lo quiere obligatorio, lo enciende en su configuración. - Si hoy la base lo exige y hace falta migración, va después de migrar. Decímelo.
46. a. Selector de fecha y búsqueda por número, mesa o importe. - Muestra solo las sucursales que esa persona puede ver. - Desde ahí se ve y se reimprime. Anular o devolver sigue las reglas de siempre, y no modifica una caja ya cerrada. - Sin migración: puede ir antes, si no obliga a repetir el ensayo.
47. a. La corrección por renglón va después de migrar. Mientras tanto se usa «Devolver» por el importe del plato. - Que la pantalla avise que el stock no cambia: «La devolución no devuelve el producto al stock.» Si el plato no se consumió, se corrige con un ajuste. - Cuando se construya: elegir el renglón devuelve la plata, resuelve el stock y deja pendiente la nota de crédito, todo junto o nada.
48. b, como el 14/11. Lo del 22/12 lo propuso un asistente y queda sin efecto. - El reparto es en proporción al precio suelto de cada producto, y suma exacto, al centavo. - En la factura, cada parte va con su IVA. En el ticket, el cliente ve el combo a un solo precio. - Si a un producto le falta el precio suelto, lo avisa al armar el combo. Al vender nunca traba. - Antes de encenderlo, que Fiscal revise la forma de repartir y me diga si hay que consultarla con el contador. - Va cuando se haga la pantalla de combos. No es para ahora.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - Contesta lo que en A-113 (punto 44) había quedado sin decidir: 45, comensales obligatorios; 46, tickets de ayer; 47, anular un solo plato; 48, combos con IVA distinto.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-115. Orden antes de migrar, factura T, factura a mano y fecha de corte

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), como la copió el orquestador:

```text
RESPUESTAS (29/12, tanda de las 10:59)
0. ORDEN: lo que ya aprobé entra ANTES de migrar el hotel. Reemplaza los «después de migrar» de mis respuestas anteriores. - Pasame una lista cerrada: cada cosa, horas estimadas, si lleva migración y de qué depende. Marcá cuáles son grandes y cuánto atrasa cada una. - Yo confirmo la lista. Desde ahí se congela: lo nuevo va después. - Con todo adentro: respaldo nuevo, ensayo completo con TODAS las migraciones, conteos y vuelta atrás probada.
1. Opción 1. Con lo ya definido: el importe sale de la T cargada, una sola vez, y no supera el IVA del alojamiento. Doble clic o dos personas a la vez no restan dos veces. En el ejemplo, total $ 112.100, y pagado eso queda en cero. Si se quita la T, el renglón se anula con otro registro.
2. Sí, construirlo. Elegir el cliente es opcional. - Suma deuda solo si la factura queda a cuenta corriente. Si se cobró en el momento, no. - Si los tickets o la estadía ya sumaron esa deuda, no se suma otra vez. - Una factura, un solo cargo, también con doble clic. - El servidor controla que el cliente sea de esa empresa. - Sacá «el dueño confirmó» de la ficha: no tiene fuente mía.
3. La fecha de corte es el día en que el hotel empiece a usar el sistema. La fijo al migrar. Lo anterior no suma solo: lo que ya deben los clientes se carga como saldo inicial.
PRÓXIMA HOJA DE TEXTOS - Turista del exterior: sí a lo de Fiscal. Si todavía no se sabe cómo paga, el aviso sale igual. Avisa, no traba. - «Pagado {pagado} · Pendiente {pendiente}»: figura como ya aprobado en tu hoja de esta mañana. No hace falta preguntarlo. - Los demás los espero con el texto exacto.
DATOS QUE FALTAN - CAJ-162: pasame qué dice y quién lo propuso. No la doy por aprobada. - Consulta a producción por la 23: pasame el texto exacto antes. Solo lectura, sin nombres ni documentos.
RAMAS - claude/indice-reglas-29-12: confirmame que no tiene nada sin mergear y la borro. - claude/capturas-quitar: sigue faltando saber si #1357 enlaza sus imágenes.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones del orquestador (no son palabras del dueño):
  - El aviso de turista del exterior es el de Fiscal, en sus dos partes, y sale aunque no se sepa cómo paga.
  - «Pagado (pagado) · Pendiente (pendiente)» es el texto de DEC-COM-270, que pasa a aprobado con esta frase.
- Anotaciones de Registro (no son palabras del dueño):
  - El punto 0 reemplaza los «después de migrar» de las respuestas anteriores; cada decisión afectada lo dice. La lista de lo que entra la confirma el dueño.
  - El enunciado de la «Opción 1» del punto 1 no está copiado acá.
  - CAJ-162 sigue pendiente: el dueño no la dio por aprobada.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-116. Pagos y Compras: preguntas 49 a 53 y grupo C

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), como la copió el orquestador:

```text
RESPUESTAS PAGOS Y COMPRAS (29/12)
49. a. El aviso muestra los puntos de venta que ya están en la ficha, por si es un error de tipeo. Declararlo sigue siendo de gerente o administrador, y delegable. La misma factura (proveedor, tipo, punto de venta y número) no se carga dos veces.
50. a. Marcada «Datos fiscales sin confirmar», y en pendientes. Su IVA se muestra aparte y no suma como crédito fiscal hasta confirmarlos. Al confirmar, se revisa qué facturas cambian y queda registro. La deuda con el proveedor no cambia.
51. a. Muestra la diferencia. El motivo es opcional.
52. a. Las dos entran en la lista cerrada. Pasame horas, y si llevan migración.
53. a. Si llega una factura en dólares, se carga en pesos con la cotización de la factura, anotando la moneda, el importe original y la cotización. Decime si hoy hay dónde anotarlo.
GRUPO C
1. Espera a Stock, de acuerdo.
2. La caja cerrada no se modifica, pero tiene que haber salida: se corrige con un movimiento de hoy que nombra el original, y la deuda vuelve a quedar pendiente. Decime si hoy se puede.
3. CAMBIAR. Ya lo definí el 25/12: Pagos funciona completo sin correo. Sin destinatario, el pedido se arma igual, se descarga y se marca «enviado por otro medio». Avisa que falta el destinatario.
4. No la doy por aprobada. Quiero poder repartir un gasto en varios rubros, con importes que sumen el total exacto. Decime horas, y si lleva migración, antes de construir.
5. Sí, pero si el resultado se corta, lo dice. Nunca una planilla incompleta sin aviso.
FALTA
- Quiero ver también las 15 A2, aunque las haya aprobado: qué hace hoy cada una, quién la propuso, qué motivo me dieron y a quién traba.
- De las 199 DEC-COM, separá solo las que bloquean, obligan o limitan. El resto, cuántas son.
- El CBU de proveedores está solo en la rama de integración: tiene que figurar en la lista cerrada.
- La caja bajo cero para pagos a proveedores: avisa, igual que la 19.
- Confirmá que el correo saliente funciona, con una prueba a mi dirección, no a la de un proveedor.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - Los enunciados de las preguntas no están copiados acá. En 52 no se entiende sin ellos qué dos cosas entran en la lista: no lleva decisión.
  - En C3 el dueño dice que lo definió el 25/12; esa frase no está en las actas ni en el registro. Vale lo que contesta acá.
  - Según el orquestador, 49 y 50 reemplazan DEC-COM-140, DEC-COM-141 y el rechazo de un punto de venta que no está en la ficha.
  - El bloque FALTA son pedidos de trabajo, salvo el aviso de caja bajo cero en pagos a proveedores.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-117. Pagos y Compras: 55, 56, las 50 decisiones, cortesías y método

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), como la copió el orquestador:

```text
RESPUESTAS 55 Y 56, Y LAS 50 DE PAGOS Y COMPRAS (29/12)
55. a. Con el permiso de reintegrar y registro. No se reintegra más que el saldo a favor disponible, y el mismo saldo no se aplica y se reintegra a la vez. Si después se anula el ajuste, primero hay que deshacer el reintegro, y el mensaje lo dice.
56. a, separando dos fechas: - Período del GASTO, para los informes: avisa y deja cargar, antes o después. - Período del IVA: no cambia. Va del mes del comprobante al actual, como contesté el 04/12 (compras, §4). Mover el gasto no mueve el IVA.
DE LAS 50, CAMBIAN - 042. A un proveedor desactivado se le puede pagar lo que se le debe. Para un pago a cuenta nuevo, avisa y deja seguir. - 023. Se combina con mi C4 de hoy: repartir en rubros por importe o por porcentaje, con suma exacta. - 215. Cambia por mi C3: el pedido se arma aunque falten el correo o la recepción. Se descarga y se marca «enviado por otro medio». - 175. Cambia por la 51: motivo opcional, en las cinco pantallas.
QUEDAN, PERO CON SALIDA. Decime si hoy la tienen: - 018. Si una orden de compra salió mal, ¿se puede anular y hacer otra? Si no se puede, eso va en la lista cerrada. - 231. Si hubo un pago después de armar el pedido, que ofrezca actualizar el importe y mandarlo, no solo frenarlo. - 008, 010 y 228. El mensaje dice qué hay que deshacer antes y lleva ahí.
El resto queda como está. Fuente que faltaba: 076, motivo del ajuste de saldo, está en mis respuestas del 04/12 (compras, §3 B).
CORTESÍAS (completa la 41 de hoy) Hay tres respuestas distintas: motivo opcional (14/11) y obligatorio (17/12, C3, y 22/12, ítem 102). Vale OPCIONAL. Sigue en pie lo demás del 17/12: permiso propio, quién la hizo y reporte por usuario y día.
MÉTODO Cuando me pregunten algo, citen TODAS las respuestas que haya sobre ese tema, no solo la primera.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - Los números de tres cifras son entradas DEC-COM. Los enunciados de 55 y 56 no están copiados acá.
  - La fuente del 04/12 sobre el motivo del ajuste de saldo está en el repo de documentos, `decisiones-del-dueno-2026-12.md`, entrada del 04/12 «Respuesta en bloque: LIVA-1, CP-5, GS-4 y CP-4»; ahí figura como resumen, no como cita literal.
  - Sobre cortesías se asienta lo de Ventas (A-113 punto 41). Las noches de cortesía de Reservas, que piden motivo, no se cambian sin confirmarlo.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-118. Respuestas a la auditoría de Stock

- Fecha: 29/12/2026 (hora de Argentina)
- Respuesta del dueño (quien: dueño), como la copió el orquestador:

```text
RESPUESTAS A LA AUDITORÍA DE STOCK (29/12)
D1, D2 y REGLA 4 (error de receta). Avisa y cobra. Lo que no se pudo descontar queda en una lista, «Ventas sin descontar», con producto, cantidad y motivo. Al corregir el depósito o la receta, se descuenta desde ahí, una sola vez.
D4. Avisa y deja. Entra marcado «Vencido» y no se usa para vender ni producir.
D5. Avisa el negativo y deja. La anulación mueve todo junto o nada.
57. Anular y avisar. El stock vuelve al producto oculto y ofrece volver a mostrarlo. Reemplaza lo del 13/11.
58. Avisa y deja, marcado «Cargado con fecha pasada», con las dos fechas. - Si hay un conteo posterior a esa fecha: «Hay un conteo del {fecha}. Puede que esto ya esté contado.» - No cambia conteos aplicados ni costos ya calculados.
59. Apagada para el hotel. Decime si la regla 36 (lote obligatorio) sigue pidiéndolo con la perilla apagada: no tendría que hacerlo.
60. Sí al aviso, NO a limitarlo por rol. Una empresa puede no usar el módulo de Compras. - El aviso dice que recibir la compra y anular el ticket ya suman solos, con acceso a cada uno. - Si hay una entrada parecida del mismo producto en los últimos días, la muestra. - Doble clic: una sola entrada.
61. Sí, y además poder resolverlo: al «Cerrar sin consumo» con platos enviados, pregunta qué pasó, igual que al anular lo enviado (25/12, plan B). Si no se puede descontar, avisa y va a «Ventas sin descontar».
R1, PLATO COMPARTIDO. El aviso y el listado entran ya. Pasame también horas de la solución de fondo: que no se pueda descontar dos veces.
COMPRAS, C1 (esperaba a Stock). Anular una compra con mercadería ya consumida: avisa que el stock queda en negativo y deja. Si está pagada, primero se deshace el pago, y el mensaje lo dice.
LISTA CERRADA - a, b, c, d, g y h: entran. - e (rinde medido) y f (packaging): ponelos aparte, con horas. Los decido al ver la lista. El packaging no se construye sin mostrarme antes el diseño. - h: si no aparece la lista de materias primas sin control, armala de nuevo.
UNA DUDA. «La unidad después no se cambia»: ¿desde cuándo, y qué hace alguien que la cargó mal? No está entre las 40 reglas y necesita una salida.
El resto de las 40 queda como está.
Ya están contestadas todas las auditorías. Ahora pasame LA LISTA CERRADA completa: cada cosa, horas, si lleva migración, de qué depende y si el hotel la necesita el primer día.
Esto NO es ningún «mergeá» ni autoriza migrar ni desplegar.
```

- Anotaciones de Registro (no son palabras del dueño):
  - Los enunciados de D1, D2, D4, D5 y de las preguntas 57 a 61 no están copiados acá.
  - «Lo del 13/11» del punto 57 es la entrada «Producto oculto: no se le puede sumar existencia» (`decisiones-del-dueno-2026-11.md`, repo de documentos).
  - «La unidad después no se cambia» es una pregunta del dueño: queda SIN DECIDIR. En el repo de documentos figura el 12/11 como resuelta por el ingeniero, «a corregir por el dueño», a partir de «no cambiarle la naturaleza».
  - El pedido de LA LISTA CERRADA es un pedido de trabajo y no lleva decisión.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-119. Mensajes del dueño del 29/12 en el chat del orquestador

- Fecha: 29/12/2026 (hora de Argentina)
- Mensajes del dueño (quien: dueño), como los copió el orquestador, cada uno literal:

```text
(a) «Sí, la seña se descuenta solo al mismo receptor»
(b) «La empresa paga a cuenta corriente»
    «A cc a los días o a veces más tiempo...»
    «Y a veces transfiere y tiene saldo a cuenta»
    «Sí, antes de migrar»
(c) «Que recepción aplique el saldo a favor»
(d) «Sí, facturar ahora viene marcado»
(e) «Igual hasta el 3 tenes tiempo asi que fíjate como mejoras. Si necesitas librerías o algo para reducir la necesidad de escritura de codigo está aprobado»
(f) «La carta la cargó el workflow»
    «Dejala como está»
(g) «Mergeá los que den verde»
    «Si»
(h) «Varias condiciones de venta: NO. Suma deuda por lo que no se cobró: total menos cobrado. Si no hay cobros registrados, pregunta cuánto queda a cuenta corriente.»
```

- Anotaciones del orquestador (no son palabras del dueño):
  - (a) es sobre la seña y la factura final (actas A-103 a A-108).
  - (b) es sobre la empresa a cuenta corriente: se construye antes de migrar.
  - (d) es al cobrar una seña o adelanto de empresa.
  - (e): «el 3» lo lee como el 3 de enero (SUPUESTO suyo).
  - (f) es sobre la carta de Hoteles del Neuquén.
  - (g): «Mergeá los que den verde» lo reiteró; «Si» contesta su pedido de «mergeá» explícito para el PR que trae `main` a integración y toca `CLAUDE.md`.
  - (h) es una línea de las respuestas del dueño «a las 7» del 29/12.

### RELEVADO por Diagnóstico desde la sesión del dueño (el orquestador no lo oyó)

```text
«Sí, elegir o dar de alta»
«Es mas seguro.y problema del negocio si no lo da de alta»
«Aplica eso a otras necesidades asi de las que vienen. Ya que eso es mas seguro»
«Aprobados, usá esos tres textos»
```

- Anotaciones del orquestador (no son palabras del dueño):
  - «Sí, elegir o dar de alta» es sobre el punto de venta del proveedor y reemplaza el punto 49 de A-116 («avisa y deja cargar»): en compras se elige de los puntos activos de la ficha o se da de alta, sin escritura libre ni nada preelegido; el alta exige `proveedores.editar_ficha` y el servidor sigue rechazando un punto no declarado.
  - El alcance de «Aplica eso a otras necesidades» está PENDIENTE de confirmar: no se aplica a otros casos todavía.
  - Los textos aprobados del piloto son los de caja bajo cero y lote vencido; para el punto de venta ya no hay texto de aviso.
  - Textos, según el orquestador: caja bajo cero, «La caja va a quedar en {importe} en efectivo», «Revisá el importe antes de seguir», «Corregir», «Registrar igual». Lote vencido, «Este lote venció el {fecha}», «Va a entrar marcado «Vencido»: no se usa para vender ni producir», «Corregir la fecha», «Cargar igual».

- Estas respuestas no autorizan migrar ni desplegar.
- Origen: lo transmitió el orquestador.

## A-120. Cinco respuestas del 29/12 numeradas por el dueño

- Fecha: 29/12/2026 (hora de Argentina)
- Respuestas del dueño (quien: dueño), como las copió el orquestador. Llegaron juntas y numeradas por el dueño, que no escribió a qué pregunta contesta cada una:

```text
1) «No todo a main completo»
2) «Las acepto»
3) «publico, fin»
4) «luego las borro a menos que bloqueen algo»
5) «despues»
```

- Anotaciones del orquestador (no son palabras del dueño): la asociación de cada respuesta a una pregunta es INTERPRETACIÓN del orquestador sobre su archivo `preguntas-del-dia-2026-12-29.md`.
  - 1, pregunta 7 (administración de Pagos): quedó primero como PENDIENTE_DE_ACLARAR, porque la puntuación es ambigua. DECIDIDA con la respuesta posterior, abajo.
  - 2, pregunta 8: acepta DEC-FIS-109 y DEC-FIS-120. DEC-FIS-114 sigue sin revisar.
  - 3, pregunta 10: el repositorio sigue público, sin escanear el historial.
  - 4, pregunta 11: las ramas `claude/capturas-quitar` y `claude/indice-reglas-29-12` no se tocan; las borra el dueño.
  - 5: confirmar la lista y «Cargar materias primas» quedan para después.
- Anotaciones de Registro (no son palabras del dueño): DEC-FIS-109 y DEC-FIS-120 todavía no están en la rama de integración (están en las ramas de sus sesiones), así que su estado se cambia ahí, citando esta acta.
- Dos mensajes posteriores del dueño (quien: dueño), como los copió el orquestador, sin que el dueño dijera a qué pregunta responde el primero:

```text
«La forma más segura con menos codigo y que sirva para la servuccion como hicimos con el pto de venta del proveedor...»

«Si: que los cinco PR de administración de Pagos entran antes de migrar (28 a 39 horas más)/// asi que gestionar bien»
```

- Anotaciones del orquestador (no son palabras del dueño):
  - El segundo mensaje contesta la pregunta 7 y queda DECIDIDO: los cinco PR de administración de Pagos entran antes de migrar. Reemplaza el estado pendiente de «No todo a main completo», que queda citada arriba como respuesta anterior.
  - El primero es el criterio de cómo construirlos. INTERPRETACIÓN del orquestador, no decisión del dueño: vale para las necesidades en que una referencia no existe y hoy se deja escribir libre (elegir entre las existentes o dar de alta, y el servidor rechaza lo demás) y para la forma de esos PR. No cierra ninguna decisión ajena.
- Estas respuestas no son ningún «mergeá» ni autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-121. Tope de archivos declarados en la prueba de alcance

- Fecha: 29/12/2026 (hora de Argentina)
- Pregunta del orquestador (no son palabras del dueño): «¿Autorizás subir de 32 a 33 el tope de archivos declarados en la prueba de alcance, declarando `nombre-o-razon-social.ts`, para destrabar #1541, #1527 y el PR final?»
- Respuesta del dueño (quien: dueño), en el chat del orquestador:

```text
Sí, autorizo subir el tope a 33
```

- Origen: lo transmitió el orquestador.

## A-122. Reparto entre sucursales de la diferencia de un gasto

- Fecha: 29/12/2026 (hora de Argentina)
- Pregunta del orquestador (no son palabras del dueño): «cómo se reparte entre sucursales la diferencia de un gasto. Hoy va entera a la sucursal de mayor importe. Con un gasto de $5.000 calculados y $9.000 en el papel, repartido 60/40, la pantalla muestra «Casa central · 60 % · $7.000» y «Norte · 40 % · $2.000»»
- Respuesta del dueño (quien: dueño), en el chat del orquestador:

```text
la regla que ya aprobé...
```

- Lectura de Padre (no son palabras del dueño): se entiende como la regla de centavos ya aprobada (mayor resto y, si empatan, el de mayor importe).
- Origen: lo transmitió el orquestador.

## A-123. Cobrar al salir: es un pago de la estadía

- Fecha: 30/12/2026 (hora de Argentina)
- Pregunta del orquestador (no son palabras del dueño): si lo cobrado al salir se marca solo como pago de la estadía, desde el día de salida (o finalizada), decidido por la base y no por quien cobra, y antes de ese día sigue siendo seña.
- Respuesta del dueño (quien: dueño):

```text
Lo que armaste si es mas seguro, lo tomo
```

- Lectura de Padre (no son palabras del dueño): confirma la regla tal como está construida.
- Origen: lo transmitió el orquestador a la sesión de Reservas.

## A-125. Bloqueo de habitación por horas o sin fecha de fin

- Fecha: 31/12/2026 (hora de Argentina)
- Pregunta del orquestador (no son palabras del dueño): si un bloqueo de habitación puede tener hora o no tener fecha de fin, para arreglos y mantenimiento.
- Respuesta del dueño (quien: dueño):

```text
Lo de la franja ya está decidido, se toma, porque nos sirve para eso. También el tema del mantenimiento. Por ejemplo, si tengo un arreglo que ya está diagnosticado que me toma 6 horas. Que el sistema, el mantenimiento, pueda bloquearlas durante 6 horas, que no se permita y después se habilite. Como que todas esas cosas salgan en automático. O si es un mantenimiento por varios días hasta que esté habilitada y demás, etcétera, etcétera.
```

- Lectura de Padre (no son palabras del dueño): se construye el bloqueo con hora y sin fin, con la migración que necesita (DEC-RES-175).
- Origen: lo transmitió el orquestador a la sesión de Mantenimiento.
- Pregunta del orquestador (no son palabras del dueño), tres decisiones: con un bloqueo por horas o sin fin vigente no se registra la entrada; con un arreglo de 10 a 16 la noche se vende igual; si a las 6 horas no terminó se carga otro a continuación.
- Respuesta del dueño (quien: dueño):

```text
Sí, me parecen bien tus 3 decisiones. Y si a las 6 horas no se terminó, yo creo que debería de haber un aviso, o que se levante y el problema del hotel si no lo renueva antes, el bloqueo.
```

- Lectura de Padre (no son palabras del dueño): las tres quedan confirmadas; el bloqueo termina solo y el aviso se diseña con la pantalla, sin procesos ni tablas.

## A-126. Turnos, dirección por empresa, eventos y horarios de entrada y salida

- Fecha: 01/01/2027 (hora de Argentina)
- Mensajes del dueño (quien: dueño), como los copió el orquestador, cada uno literal.

### 1. Turnos, antes de migrar

```text
«Bueno dale todo manda todo a hacer turnos también»
«Antes de migrar»
```

### 2. Lo pendiente de turnos, aunque reabra el ensayo

```text
«Ya se que se reabre el ensayo, pero todo eso que quedó pendiente. El profesional, barbero todo lo quiero YA»
```

### 3. Dirección para los distintos rubros

```text
«Perfil por empresa»
```

- Contexto según el orquestador (no son palabras del dueño): Contesta la pregunta: misma dirección para todos con perfil por empresa, o dirección propia por rubro.

### 4. Mínimo de comensales de un evento

```text
«La sesion de referencias. , ¿se cobra igual el mínimo o lo que realmente fue con un aviso? Que se permita al cerrar, no? Eso es de negoció no nos metemos ahí»
«Tu propuesta, con la ventana»
```

- Contexto según el orquestador (no son palabras del dueño): La propuesta que el segundo mensaje acepta: al cerrar, una ventana con el mayor entre el mínimo y lo real propuesto; quien cierra lo confirma o lo baja; se cobra con el cargo manual que ya existe.

### 5. Turnos como módulo

```text
«Y si si turnos tiene q ser modulo por separado esta bien»
```

### 6. Entrada antes y salida después de hora

```text
«No. Porque el importe no debería de ser manual, o sí podría dejar sobreescribir como se hace siempre y venir del catálogo de producto, ¿no? Sin embargo, nosotras habíamos charlado más cosas y como que lo mío era más fino, eso de tener el horario de check-in y check-out y que las reservas se tomen en base a esos datos, conocer cuándo ingresó antes, cuándo ingresó después, la franja de tiempo de limpieza y demás.»
«Sí, eso mismo / Por eso es franjas de horas. Horario de check-in y checkout. También hablamos de franjas de mantenimiento. Buscalo y que te ayude referencias debe tener menos contexto que vos»
```

### 7. Permiso de cambiar el importe al cerrar el evento

```text
«Sigue así si estas de acuerdo con referencias...»
```

- Contexto según el orquestador (no son palabras del dueño): Respuesta a la propuesta de quién puede bajar o editar el importe propuesto al cerrar el evento.

### 8. Limpieza de habitaciones y pregunta sobre el ingreso de los indicadores

```text
«Sí, construí la limpieza de habitaciones. Porque iria sin IVA el ingreso?»
```

- Contexto según el orquestador (no son palabras del dueño): la primera frase responde a si se construye la función de limpieza con el candado de no dar entrada a una habitación que no pasó por limpieza; la segunda es una pregunta, no una decisión (el orquestador le respondió que la propuesta de ingreso sin IVA es suya y no hay decisión registrada).

### 9. Importe de un producto con precio al cargarlo a la habitación

- Pregunta del orquestador (no son palabras del dueño): «¿querés poder cambiar el importe de un producto que tiene precio al cargarlo a la habitación, y con qué permiso (gerente, administrador o recepción)?»

```text
«Que la recepción pueda cambiar el importe»
```

- Contexto según el orquestador (no son palabras del dueño), SUPUESTO suyo: alcanza solo al cargo a la habitación, con un permiso nuevo y acotado a ese cargo (no `productos.cambiar_precio`); quién lo tiene de fábrica queda a confirmar.

- Respuesta del dueño (01/01/2027, vía Padre) a quién puede cambiar ese importe y sobre qué productos:

```text
«La 1, a todo producto y operador de fábrica»
```

- Contexto según el orquestador (no son palabras del dueño): «la 1» es su opción «cualquier producto que se cargue a una habitación, con registro de precio de catálogo, importe escrito, quién y cuándo» (las otras eran «solo los marcados como importe modificable» y «ninguno»). «Operador de fábrica» contesta que «recepción» es el rol operador y que el permiso nuevo y acotado va de fábrica para gerente, administrador y operador. Reemplaza el «queda a confirmar» de arriba.

### 10. Indicador: sin y con

```text
«Sin y con, si total ya lo conocemos no?»
```

- Contexto según el orquestador (no son palabras del dueño): es sobre el indicador.

- Las frases del punto 1 ya están citadas en DEC-RES-191.
- Estas respuestas no autorizan migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-127. Agencias, catálogo compartido y política de cancelación por tarifa

- Fecha: 01/01/2027 (hora de Argentina)
- Respuesta del dueño (quien: dueño), literal, como la copió el orquestador. Una sola frase para las tres recomendaciones:

```text
«Sí, me parecen bien»
```

- Recomendaciones del orquestador que acepta (no son palabras del dueño):
  1. Agencias y comisiones: extra aparte (módulo propio, apagado por defecto, se engancha a cualquier reserva que venga por una agencia, alojamiento o turnos); cómo se liquida es del negocio y se diseña flexible. Registrada como DEC-RES-221.
  2. Catálogo compartido entre sucursales: no se generaliza todavía (las tarifas ya vinculan hasta 10 sucursales); se hace cuando un cliente con varias sucursales lo pida. Registrada como DEC-CAT-082.
  3. Política de cancelación: por tarifa, con la de la sucursal como valor por defecto; la devolución de seña no cambia (DEC-CCL-025, DEC-CAJ-126). Registrada como DEC-RES-222.
- Las tres son para después de migrar. No autorizan construir, migrar ni desplegar.
- Origen: el dueño respondió en el chat del orquestador, que lo transmitió.

## A-128. Respuestas del dueño del 02/01/2027

- Fecha: 02/01/2027 (hora de Argentina)
- Mensajes del dueño (quien: dueño), como los copió el orquestador, cada uno literal.

### 1. Quien atiende el teléfono

```text
«Y si, no?»
```

- Contexto según el orquestador (no son palabras del dueño): responde a «¿quien atiende el teléfono puede dar turnos y reservar mesas desde el primer día, sin que un gerente le habilite el permiso?»; el orquestador lo lee como sí. Que el operador pueda «ver todas las agendas» y que «deshacer» pida el mismo permiso que cancelar son supuestos del orquestador.

### 2. Construir los briefs en rama

```text
«Pero su podemos tener todos los briefs hechos aunque sea en local hay q hacerlo»
«Busca hacerlo rápido, trabajo en paralelo lo que sea...»
```

- Contexto según el orquestador (no son palabras del dueño): se construye en rama y se prueba en local. Lo que el dueño ya dejó para antes de migrar (Turnos y mesa y evento, DEC-RES-191) sigue su camino; el resto de los briefs no entra a integración ni sus migraciones sin autorización del dueño, y agencias y comisiones (DEC-RES-221) queda para después de migrar HDN; para ese módulo reemplaza «sin construir» solo para las ramas.

### 3. Grupo de sucursales

```text
«Si lo de grupo es una comodidad y es efectiva hacela»
```

- Contexto según el orquestador (no son palabras del dueño): la comodidad tiene que demostrarse (5 sucursales con el grupo en una acción).

### 4. Agencia

```text
«En este caso sucursal»
```

- Contexto según el orquestador (no son palabras del dueño): responde si la agencia del cliente de cinco hosterías es empresa separada o sucursal.
