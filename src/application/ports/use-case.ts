/**
 * Porta de ENTRADA (driving port): o que o mundo externo pode pedir à aplicação.
 * Adapters de entrada (HTTP, CLI, filas...) dependem apenas desta abstração.
 */
export interface UseCase<Input, Output> {
  execute(input: Input): Promise<Output>;
}
