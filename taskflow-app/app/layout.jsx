export const metadata = {
  title: "TaskFlow — správa projektů a úkolů",
  description: "Interní nástroj pro správu úkolů, týmu a schůzek.",
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="cs">
      <body style={{ margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
