import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dbCredentials: {
    url:
      process.env['DATABASE_URL'] ??
      'postgres://ticketcraft:ticketcraft@localhost:5432/ticketcraft',
  },
});
