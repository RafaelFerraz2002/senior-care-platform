import { Faker, pt_PT } from '@faker-js/faker';

export interface OrganizacaoFicticia {
  id: string;
  nome: string;
}

export interface FakeDataGenerator {
  nomePessoa(): string;
  dataNascimento(): Date;
  organizacao(): OrganizacaoFicticia;
}

/** Data de referência fixa, para as datas geradas dependerem só da semente e não do relógio. */
const referenceDate = new Date('2026-01-01T00:00:00Z');

/**
 * Gerador de dados fictícios (nunca reais) para seeds, testes e demonstrações.
 * Cada gerador tem a sua própria instância do faker: a mesma semente dá sempre os mesmos dados.
 */
export function createFakeDataGenerator(seed: number): FakeDataGenerator {
  const faker = new Faker({ locale: [pt_PT] });
  faker.seed(seed);
  return {
    nomePessoa: () => faker.person.fullName(),
    // Pessoas idosas (65 a 95 anos em 2026), o público das respostas sociais.
    dataNascimento: () =>
      faker.date.birthdate({ mode: 'age', min: 65, max: 95, refDate: referenceDate }),
    organizacao: () => ({
      id: uuidV7(faker),
      nome: `Associação ${faker.location.city()} (fictícia)`,
    }),
  };
}

/** Semente das organizações de teste: a A e a B são as mesmas em todos os testes e execuções. */
const SEMENTE_ORGANIZACOES = 2026;

/** As organizações A e B dos testes de isolamento (ADR-002, multi-organização). */
export function organizacoesDeTeste(): { a: OrganizacaoFicticia; b: OrganizacaoFicticia } {
  const generator = createFakeDataGenerator(SEMENTE_ORGANIZACOES);
  const a = generator.organizacao();
  let b = generator.organizacao();
  // Um nome repetido estragaria os testes que distinguem a A da B pelo nome.
  while (b.nome === a.nome) {
    b = generator.organizacao();
  }
  return { a, b };
}

/** Um ano em milissegundos: o desvio máximo do tempo do UUID em relação à data de referência. */
const UM_ANO_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * UUID v7 (RFC 9562) a partir do faker, sem dependências novas: 48 bits de tempo, a versão 7,
 * a variante RFC 4122 e o resto aleatório. O tempo é a data de referência mais um desvio do faker,
 * para não haver dois ids iguais e o resultado depender só da semente.
 */
function uuidV7(faker: Faker): string {
  const time = referenceDate.getTime() + faker.number.int({ min: 0, max: UM_ANO_MS });
  const timeHex = time.toString(16).padStart(12, '0');
  const randA = faker.string.hexadecimal({ length: 3, casing: 'lower', prefix: '' });
  const variant = faker.helpers.arrayElement(['8', '9', 'a', 'b']);
  const randB = faker.string.hexadecimal({ length: 15, casing: 'lower', prefix: '' });
  return [
    timeHex.slice(0, 8),
    timeHex.slice(8, 12),
    `7${randA}`,
    `${variant}${randB.slice(0, 3)}`,
    randB.slice(3),
  ].join('-');
}
