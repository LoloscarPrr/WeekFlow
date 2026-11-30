# Política de privacidad de WeekFlow

Última actualización: 30 de noviembre de 2026

WeekFlow es una aplicación de organización personal para Android. Esta política explica qué datos usa la aplicación, dónde se procesan y qué controles tiene la persona usuaria.

## Cuenta WeekFlow opcional

WeekFlow puede usarse sin crear una cuenta. Si una persona decide crear una Cuenta WeekFlow, Firebase Authentication, un servicio de Google, procesa los datos necesarios para identificar y recuperar esa cuenta:

- dirección de correo electrónico;
- identificador único de usuario (UID);
- nombre visible elegido por la persona;
- metadatos técnicos de autenticación administrados por Firebase, como fechas de creación y último acceso.

La contraseña es procesada por Firebase Authentication. WeekFlow no la guarda en SQLite, no la incluye en sus registros de planificación y no la almacena deliberadamente en sus propios archivos.

La finalidad de estos datos es permitir crear una cuenta, iniciar y cerrar sesión, recuperar el acceso, verificar el correo y administrar la identidad. Esta versión no usa la cuenta para sincronizar horarios, comidas, movimiento, descanso ni otros registros personales entre dispositivos.

La persona puede eliminar su identidad desde la pantalla **Asistente → Cuenta WeekFlow**. Firebase puede exigir una autenticación reciente antes de completar una eliminación sensible. Eliminar o cerrar la cuenta no borra automáticamente la planificación que permanece localmente en el dispositivo; esos datos pueden eliminarse borrando los datos de la aplicación o desinstalándola, sujeto al comportamiento de copia de seguridad de Android.

## Datos que permanecen en el dispositivo

WeekFlow guarda localmente en una base de datos de la aplicación:

- jornadas y horarios de trabajo;
- momentos importantes y planificación diaria;
- registros de comida, movimiento y descanso;
- preferencias, estado de la aplicación y consentimiento de privacidad.

Tu planificación no se sincroniza con tu cuenta. Los respaldos que guardes voluntariamente son archivos independientes, no una sincronización automática.

## Respaldos y restauración

Desde Privacidad y datos puedes guardar un respaldo de los registros compatibles en una carpeta que tú elijas. Los nuevos respaldos de la aplicación están protegidos mediante cifrado y una contraseña de tu elección. WeekFlow no guarda esa contraseña ni ofrece recuperarla. Si eliges una carpeta de un proveedor de almacenamiento en la nube, ese proveedor puede sincronizar el archivo según su propia configuración. Los archivos antiguos sin cifrar no se protegen retroactivamente.

La restauración revisa la compatibilidad de los registros y requiere confirmación. Puede conservar una copia previa local para deshacer la operación, además de solicitar un archivo de respaldo protegido antes de sustituir datos existentes. La copia local de reversión y la base de datos del teléfono no se cifran por esta función. Las copias externas que hayas guardado permanecen bajo tu control; eliminar tu cuenta no las elimina.

## Cámara, imágenes y archivos

La cámara y los selectores de archivos se usan cuando eliges importar un horario, revisar ingredientes en Food o guardar y abrir respaldos. El flujo habitual de lectura de imágenes, PDF y planillas de horarios se realiza en el dispositivo. La opción de IA visual, cuando esté disponible, requiere una autorización adicional para enviar la imagen.

### Conversación con IA (opcional, según disponibilidad)

La app puede ofrecer un botón separado «Conversar con IA · enviar» **solo si el servidor está configurado**. Al tocarlo, la persona autoriza el envío de su mensaje y un máximo de seis intervenciones recientes, junto a un resumen mínimo del estado actual: fecha, energía, descripción de jornada, estado de Move, título de Rest y cantidad de registros de Food. Se envían a un servidor WeekFlow (Supabase) que consulta a OpenAI. **La app no adjunta automáticamente el nombre del perfil, fotos, horarios completos de compañeros ni títulos de alimentos**. Sin embargo, cualquier dato personal que la persona escriba en el mensaje sí se transmite; evita información sensible o de terceros. No se transmiten mensajes al escribir sin tocar el botón.

El historial de la conversación existe solo en memoria mientras la pantalla está abierta; no se guarda en SQLite ni se usa para entrenar modelos desde WeekFlow. El backend solicita `store:false` a OpenAI, pero esto no implica ausencia absoluta de retención técnica por los proveedores, que operan bajo sus políticas. El servicio requiere Cuenta WeekFlow autenticada con correo verificado. El asistente no ejecuta acciones sugeridas por IA: el motor local las valida y exige confirmación explícita.

Sin servidor activo, la aplicación conserva «Interpretar» de funcionamiento local y no transmite datos de la conversación. El servicio puede no estar disponible o estar sujeto a límites de uso.

### IA visual de horarios, únicamente si se habilita

Según disponibilidad, puede habilitarse un botón separado «Interpretar con IA visual (opcional)». Este botón **no aparece ni transmite datos** si el servidor de visión no está configurado. Si se habilita, la app requiere una sesión de Cuenta WeekFlow y pide autorización explícita **para cada imagen** antes de subir esa imagen y el nombre buscado a un servidor WeekFlow (Supabase) que la envía al proveedor de IA (OpenAI) para extraer siete jornadas. La imagen puede mostrar nombres y turnos de compañeros; no se debe enviar material de terceros sin autorización. No se transmiten otros documentos ni el calendario guardado. El servidor está diseñado sin almacenamiento deliberado de fotos y solicita `store:false` al proveedor; esto no equivale a asegurar que toda la infraestructura carece de retención técnica. La persona puede seguir usando siempre OCR local, y WeekFlow no guarda ningún horario importado sin confirmación.

El flujo normal de captura se mantiene local aunque la opción remota no esté disponible.

En Food, una foto elegida o tomada se procesa localmente para leer nombres o etiquetas visibles y proponer candidatos de despensa. La foto no se guarda como parte de la despensa ni se sube a servidores de WeekFlow. Los candidatos solo se incorporan cuando la persona los revisa y confirma; si la imagen no permite reconocer suficiente texto, se puede completar manualmente.

WeekFlow no adjunta deliberadamente estas imágenes a informes de fallos.

## Notificaciones

Los recordatorios habituales de WeekFlow se programan en el dispositivo. Android controla sus permisos y entrega; programarlos no garantiza su recepción. Las versiones de desarrollo pueden ofrecer una prueba remota experimental, separada de los recordatorios habituales: si una cuenta autorizada la solicita, se envía su identificador de notificaciones al servicio WeekFlow para probar la entrega mediante Firebase Cloud Messaging. Esta prueba no envía la agenda y no está disponible en la interfaz comercial.

## Informes técnicos de fallos opcionales

Los informes de fallos están desactivados por defecto. Si la persona los activa expresamente en **Asistente → Privacidad y datos**, WeekFlow utiliza Firebase Crashlytics, un servicio de Google, para recibir:

- registros de fallos y diagnósticos técnicos;
- versión de la aplicación;
- modelo, arquitectura y versión del sistema operativo del dispositivo;
- fecha y hora del fallo;
- identificadores de instalación utilizados por Firebase para agrupar y diagnosticar incidentes.

La finalidad exclusiva es detectar problemas de estabilidad y corregir errores. WeekFlow no vende estos datos, no los usa para publicidad y no configura deliberadamente el UID de la Cuenta WeekFlow como identificador de usuario en Crashlytics. Google procesa esta información como proveedor técnico y puede hacerlo en los países donde mantiene infraestructura.

Al desactivar esta opción, WeekFlow detiene la recopilación futura y solicita eliminar los informes que aún no se hayan enviado desde el dispositivo. Los informes ya transmitidos siguen la retención aplicable de Firebase Crashlytics.

## Compartición, venta y publicidad

WeekFlow no contiene anuncios y no vende datos personales. Google Firebase actúa como proveedor técnico únicamente para los servicios activados en esta versión:

- Firebase Authentication, cuando la persona usa una Cuenta WeekFlow;
- Firebase Crashlytics, solo cuando la persona habilita expresamente los informes técnicos de fallos.

La planificación local no se comparte con esos servicios en esta versión.

## Seguridad

WeekFlow limita el tratamiento a los datos necesarios para las funciones descritas. Las operaciones de autenticación y los informes opcionales se transmiten mediante conexiones cifradas administradas por Firebase. Ningún sistema es infalible; por eso se evita recopilar información personal que no sea necesaria.

## Menores de edad

WeekFlow no está dirigida a menores de 13 años ni está diseñada para recopilar deliberadamente sus datos personales.

## Cambios a esta política

Si cambia el tratamiento de datos, especialmente si se habilita sincronización en la nube, esta política y la información dentro de la aplicación se actualizarán antes de distribuir la nueva conducta.

## Contacto

Para consultas o solicitudes de privacidad, abre una [consulta en el repositorio oficial de WeekFlow](https://github.com/LoloscarPrr/WeekFlow/issues/new). No incluyas horarios, imágenes, contraseñas, datos de salud ni otra información sensible, porque las consultas pueden ser públicas.
