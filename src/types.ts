export type ExpenseType = 'maintenance' | 'upgrade' | 'routine'
export type Priority = 'low' | 'medium' | 'high'

/** Ligação do carro com a tabela FIPE: códigos da API e o valor na hora de vincular (base da variação). */
export interface FipeLink {
  brandId: string
  modelId: string
  yearId: string // ex.: "2014-3" (ano-combustível)
  label: string // ex.: "Honda Civic EXL 2.0"
  basePrice: number
  baseMonth: string // ex.: "novembro de 2026"
}

export interface Car {
  id: string
  name: string
  model?: string
  year?: number
  fipe?: FipeLink
}

/** Série de gasto recorrente ("troca de óleo a cada 10.000 km ou 12 meses"): pelo menos um dos dois intervalos. */
export interface Service {
  id: string
  carId: string
  name: string
  everyKm?: number
  everyMonths?: number
}

export interface Category {
  id: string
  name: string
  isFallback?: boolean // "Outros": não pode ser removida
}

export interface Expense {
  id: string
  description: string
  amount: number // em reais, 2 casas decimais
  date: string // ISO yyyy-mm-dd
  categoryId: string
  carId: string
  type: ExpenseType
  odometer?: number // km
  notes?: string
  attachments?: string[] // ids das fotos (nota fiscal etc.)
  serviceId?: string // série de gasto recorrente a que pertence
  createdAt: string
}

export interface PlannedExpense {
  id: string
  description: string
  estimatedAmount: number
  estimatedMax?: number // se for faixa de preço
  categoryId: string
  carId: string
  type: ExpenseType
  priority: Priority
  notes?: string
  status: 'planned' | 'done'
  expenseId?: string // preenchido ao virar gasto real
}

export interface AppData {
  cars: Car[] // do mais antigo para o mais novo; sempre há pelo menos um
  categories: Category[]
  expenses: Expense[]
  planned: PlannedExpense[]
  services: Service[] // séries de gasto recorrente (de todos os carros)
}

/**
 * Formato aceito na importação (backup JSON ou migração do navegador): backups antigos não têm carros
 * nem `carId`. Quem não traz carro cai no carro escolhido na importação.
 */
export interface BackupData {
  cars?: Car[]
  services?: Service[]
  categories: Category[]
  expenses: (Omit<Expense, 'carId'> & { carId?: string })[]
  planned: (Omit<PlannedExpense, 'carId'> & { carId?: string })[]
}

export const EXPENSE_TYPE_LABEL: Record<ExpenseType, string> = {
  maintenance: 'Manutenção',
  upgrade: 'Valorização',
  routine: 'Rotina',
}

export const EXPENSE_TYPE_HINT: Record<ExpenseType, string> = {
  maintenance: 'Mantém o carro funcionando',
  upgrade: 'Agrega valor ou conforto',
  routine: 'Custo de uso do dia a dia',
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
}
