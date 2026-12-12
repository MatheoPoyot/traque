import { defineConfig } from 'drizzle-kit';

// Génère les migrations SQL (dossier drizzle/) à partir de src/db/schema.ts.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
