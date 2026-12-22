# Sattra

## Reglas de Firestore

Firebase usa `firestore.local.rules`, excluido de Git y Vercel. En una instalación nueva, recupera la copia privada vigente antes de desplegar las reglas. El archivo `firestore.rules` es una plantilla sin administradores. Publicarla sin completar la lista de correos deshabilitaría el acceso al panel.

Las credenciales de servicio se guardan fuera de la web. La configuración del cliente de Firebase en `js/firebase-config.js` se sirve al navegador.
