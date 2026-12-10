// Carrega o arquivo .env (se existir) antes de qualquer outro módulo ler process.env.
// No Render as variáveis vêm das configurações do serviço, então o arquivo não é necessário lá.
try {
  process.loadEnvFile();
} catch {
  // sem .env: tudo bem
}
