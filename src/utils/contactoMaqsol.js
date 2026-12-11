// Datos de contacto de soporte MAQSOL (botones de ayuda y WhatsApp)
export const CONTACTO_MAQSOL = {
  correo: "abalam@maqsol.com.mx",
  whatsapp: "529982157262", // +52 998 215 7262
  whatsappTexto: "998 215 7262",
  web: "https://maqsol.com.mx",
  webTexto: "maqsol.com.mx"
};

export const enlaceWhatsApp = (mensaje) => "https://wa.me/" + CONTACTO_MAQSOL.whatsapp + "?text=" + encodeURIComponent(mensaje);
