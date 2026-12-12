import { describe, expect, it } from 'vitest';

import { createFakeDataGenerator, organizacoesDeTeste } from './index.js';

describe('createFakeDataGenerator', () => {
  it('a mesma semente gera os mesmos dados', () => {
    const a = createFakeDataGenerator(42);
    const b = createFakeDataGenerator(42);
    expect(a.nomePessoa()).toBe(b.nomePessoa());
    expect(a.dataNascimento().toISOString()).toBe(b.dataNascimento().toISOString());
  });

  it('sementes diferentes geram dados diferentes', () => {
    expect(createFakeDataGenerator(1).nomePessoa()).not.toBe(
      createFakeDataGenerator(2).nomePessoa(),
    );
  });

  it('gera datas de nascimento de pessoas idosas', () => {
    const data = createFakeDataGenerator(7).dataNascimento();
    const age = 2026 - data.getFullYear();
    expect(age).toBeGreaterThanOrEqual(64);
    expect(age).toBeLessThanOrEqual(96);
  });
});

describe('organizações fictícias', () => {
  it('a mesma semente gera a mesma organização', () => {
    expect(createFakeDataGenerator(42).organizacao()).toEqual(
      createFakeDataGenerator(42).organizacao(),
    );
  });

  it('o id da organização é um UUID v7', () => {
    const { id } = createFakeDataGenerator(3).organizacao();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('as organizações A e B são diferentes e iguais em todas as execuções', () => {
    const { a, b } = organizacoesDeTeste();
    expect(a.id).not.toBe(b.id);
    expect(a.nome).not.toBe(b.nome);
    expect(organizacoesDeTeste()).toEqual({ a, b });
  });
});
