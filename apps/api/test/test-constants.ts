// Constantes partilhadas pelo global-setup e pelos testes. Este ficheiro não importa o vitest:
// o global-setup corre fora dos ficheiros de teste.

/** A base modelo: recebe as migrações uma vez, no global-setup. Os testes nunca lhe tocam. */
export const TEMPLATE_DATABASE = 'scp_test';

/** Palavras-passe locais e óbvias, só do contentor descartável dos testes. */
export const TEST_PASSWORDS = {
  superuser: 'superutilizador-de-teste',
  dono: 'dono-de-teste',
  app: 'app-de-teste',
} as const;
