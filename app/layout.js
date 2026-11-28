import "./globals.css";

export const metadata = {
  title: "Llantas Antares AI | Predicción de Riesgo de Recaudo",
  description:
    "Sistema predictivo de cartera basado en Gradient Boosting para anticipar recaudo lento en Llantas Antares.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body className="antialiased min-h-screen flex flex-col bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}