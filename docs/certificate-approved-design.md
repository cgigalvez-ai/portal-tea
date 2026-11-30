# Integración de la maqueta PEMP aprobada 04

Se activa `PEMP-APPROVED-05` en el servicio PDF existente. La composición sigue la maqueta aprobada: encabezado EQUIPO PEMP y sello ACREDITADO con check; declaración breve; identificación, serie, datos en dos columnas; una vigencia compacta; QR grande y código de acreditación pequeño junto al QR; acentos de borde rojo/antracita.

## Generación

El documento sigue siendo A4 de una página y dinámico. Textos, figuras, bordes, check y QR se dibujan mediante código y se conservan seleccionables/vectoriales donde corresponde. La maqueta completa no se utiliza como fondo. Solo se inserta la ilustración aislada de la máquina, documentada como conceptual en `src/assets/brand/pemp/README.md`. Colores desde los tokens existentes y tipografía incrustada.

Los datos y fechas se leen de la aprobación registrada. No se renumeran códigos ya emitidos ni se cambian estados, permisos, requisitos, vigencia o snapshots. El código ilustrativo PEMP-EQ de la maqueta no sustituye la identificación real de los expedientes. Las representaciones anteriores y sus bytes originales permanecen archivados; la nueva versión se utiliza al descargar los documentos vigentes, mediante el mecanismo de plantillas versionadas existente. El renderer anterior se conserva en `server/certificate-pdf-legacy-v2.mjs`.

Los documentos operativos muestran ACREDITADO. Las descargas siguen exigiendo acreditación vigente. La opción interna de pruebas `draft` muestra BORRADOR / NO VÁLIDO COMO ACREDITACIÓN, sin el estado ACREDITADO; no modifica los documentos operativos.

## QR real de identificación

Se añadió únicamente `qrcode-generator` (MIT, sin dependencias runtime adicionales) para sustituir el QR ficticio de la maqueta por una matriz QR escaneable. Se dibuja como cuadrados vectoriales y tiene margen blanco de cuatro módulos.

Contenido: JSON con `type: PEMP`, código de acreditación y código de verificación ya registrado. No contiene nombre, DNI, archivos, credenciales, cookies, dirección privada de servidor ni una URL inventada. Es un identificador, no una verificación pública ni una firma digital. La validación pública sigue sin implementarse y no se publican datos mediante este cambio.

Se comprobó la lectura del QR del PDF renderizado con el lector independiente de macOS; devolvió los identificadores exactos del ejemplo. La descarga autenticada y sus reglas no se cambian.

## Alcance

Sin cambios de Home, sidebar, autenticación, roles, APIs de Google, esquema de decisiones ni rutas del portal. Los cambios se limitan al renderer y sus recursos, la dependencia QR y pruebas/documentación correspondientes.
