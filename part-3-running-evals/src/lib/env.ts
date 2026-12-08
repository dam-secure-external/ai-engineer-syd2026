try {
  process.loadEnvFile();
} catch {
  // No .env file: the shell environment is used as is.
}
