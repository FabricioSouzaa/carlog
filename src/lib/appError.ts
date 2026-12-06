/** Erro com texto próprio para o usuário (ex.: "esse gasto não existe mais"): o formulário mostra a mensagem em vez do aviso genérico de conexão. */
export class AppError extends Error {}

const NETWORK_HINT = 'Não foi possível salvar agora. Verifique a conexão e toque em salvar de novo: o que você digitou foi mantido.'

/** Mensagem para o formulário: a do próprio app, se for um AppError; senão o aviso de conexão (repetir pode resolver). */
export function saveErrorMessage(e: unknown): string {
  return e instanceof AppError ? e.message : NETWORK_HINT
}
