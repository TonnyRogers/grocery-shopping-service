/**
 * Porta de SAÍDA para os códigos de convite de compartilhamento.
 *
 * O código é uma credencial ao portador: quem o tem entra no carrinho.
 * Por isso a aplicação não gera nem guarda o código em claro:
 *  - generate(): valor aleatório de alta entropia (CSPRNG), impossível de adivinhar;
 *  - hash(): o que vai para o banco e é usado na busca. Um vazamento do banco
 *    não entrega convites utilizáveis.
 *
 * Fica atrás de uma porta pelo mesmo motivo de Clock e IdGenerator: o núcleo
 * não chama `node:crypto` diretamente e os testes podem usar valores fixos.
 */
export interface InviteCodes {
  generate(): string;
  hash(code: string): string;
}
