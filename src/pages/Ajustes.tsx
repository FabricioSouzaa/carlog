import { lazy, Suspense, useRef, useState } from 'react'
import { CarsSection } from '../components/CarsSection'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { PasswordForm } from '../components/PasswordForm'
import { Notice } from '../components/Notice'
import { validateBackup } from '../lib/backup'
import { categoryColorClass } from '../lib/categoryColor'
import { CATEGORY_NAME_MAX, MAX_BACKUP_BYTES } from '../lib/limits'
import { clearMigratedCopy, hasMigratedCopy, loadLegacyData, markLegacyMigrated } from '../storage/legacy'
import { supabase } from '../supabase'
import { todayISO } from '../lib/format'
import { THEME_LABEL, type ThemeChoice } from '../lib/theme'
import type { DataApi } from '../useData'
import type { ThemeApi } from '../useTheme'

// carrega só quando abre: o relatório não pesa na tela de Ajustes
const SaleReport = lazy(() => import('../components/SaleReport').then((m) => ({ default: m.SaleReport })))

export function Ajustes({ api, email, theme }: { api: DataApi; email: string; theme: ThemeApi }) {
  const { data } = api
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [noticeN, setNoticeN] = useState(0)
  const setMessage = (text: string, error = false) => {
    setNotice(text ? { text, error } : null)
    if (text) setNoticeN((n) => n + 1)
  }
  const [busy, setBusy] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [legacy, setLegacy] = useState(loadLegacyData)
  const [migratedCopy, setMigratedCopy] = useState(hasMigratedCopy)
  // carro que recebe o que vier sem carro (backup antigo, dados do navegador); sem escolha, o carro em uso
  const [importCar, setImportCar] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  const [reportN, setReportN] = useState(0)
  const activeCar = data.cars.find((c) => c.id === api.activeCarId)
  const importCarId = data.cars.some((c) => c.id === importCar) ? importCar : api.activeCarId
  const importCarName = data.cars.find((c) => c.id === importCarId)?.name ?? ''
  const fileRef = useRef<HTMLInputElement>(null)

  const nameTaken = (name: string, exceptId?: string) =>
    data.categories.some((c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase())

  function addCategory() {
    const name = newName.trim()
    if (!name) return
    if (nameTaken(name)) return setMessage('Já existe uma categoria com esse nome.', true)
    api.addCategory(name)
    setNewName('')
    setMessage('')
  }

  function saveRename(id: string) {
    const name = editName.trim()
    if (!name) return
    if (nameTaken(name, id)) return setMessage('Já existe uma categoria com esse nome.', true)
    api.renameCategory(id, name)
    setEditingId(null)
    setMessage('')
  }

  function remove(id: string, name: string) {
    const all = api.allData // categorias são da conta: conta os lançamentos de todos os carros
    const used = all.expenses.filter((e) => e.categoryId === id).length + all.planned.filter((p) => p.categoryId === id).length
    const extra = used > 0 ? ` Os ${used} lançamentos dela vão para "Outros".` : ''
    if (window.confirm(`Remover a categoria "${name}"?${extra}`)) api.removeCategory(id)
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify({ ...api.allData, services: api.allData.services.filter((s) => api.allData.expenses.some((e) => e.serviceId === s.id)) }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `carlog-${todayISO()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function importJson(file: File) {
    if (file.size > MAX_BACKUP_BYTES) {
      if (fileRef.current) fileRef.current.value = ''
      return setMessage(`Arquivo grande demais para um backup (máximo ${MAX_BACKUP_BYTES / 1024 / 1024} MB).`, true)
    }
    setBusy(true)
    try {
      let parsed: unknown
      try {
        parsed = JSON.parse(await file.text())
      } catch {
        return setMessage('Esse arquivo não é um JSON válido. Use um backup exportado por este app.', true)
      }
      const check = validateBackup(parsed)
      if (!check.ok) return setMessage(`Não foi possível importar. ${check.error}`, true)
      const r = await api.importData(check.data, { carId: importCarId })
      setMessage(`Backup importado: ${r.expenses} gastos e ${r.planned} planejados adicionados.`)
    } catch {
      setMessage('A importação falhou e pode ter ficado pela metade. Confira Gastos e Planejados antes de tentar de novo, para não duplicar.', true)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function migrateLegacy() {
    if (!legacy) return
    const check = validateBackup(legacy)
    if (!check.ok) return setMessage(`Não foi possível enviar os dados antigos. ${check.error} Nada foi apagado deste navegador.`, true)
    setBusy(true)
    try {
      const r = await api.importData(check.data, { withLegacyImages: true, carId: importCarId })
      markLegacyMigrated()
      setLegacy(null)
      setMigratedCopy(hasMigratedCopy())
      setMessage(
        `Enviado para sua conta: ${r.expenses} gastos, ${r.planned} planejados e ${r.photos} fotos.` +
          (r.photosSkipped ? ` ${r.photosSkipped} foto(s) não puderam ser enviadas (acima de 3 MB ou fora do formato JPEG).` : ''),
      )
    } catch {
      setMessage('Não foi possível enviar os dados e o envio pode ter ficado pela metade. Nada foi apagado deste navegador; confira Gastos e Planejados antes de tentar de novo, para não duplicar.', true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-3xl">Ajustes</h1>
      {notice && <Notice key={noticeN} tone={notice.error ? 'error' : 'ok'}>{notice.text}</Notice>}

      <section className="card space-y-3">
        <h2 className="font-semibold">Aparência</h2>
        <p className="muted">“Sistema” acompanha o claro ou escuro do seu aparelho. A escolha vale só neste aparelho.</p>
        <div role="group" aria-label="Tema do app" className="inline-flex rounded-xl border border-line-strong p-1">
          {(['system', 'light', 'dark'] as ThemeChoice[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={theme.choice === c}
              onClick={() => theme.change(c)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium ${theme.choice === c ? 'bg-wash text-wash-ink' : 'text-ink-soft hover:bg-track'}`}
            >
              {THEME_LABEL[c]}
            </button>
          ))}
        </div>
      </section>

      <CarsSection api={api} onMessage={setMessage} />

      <section className="card space-y-3">
        <h2 className="font-semibold">Categorias</h2>
        <ul className="divide-y divide-rule">
          {data.categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              {editingId === c.id ? (
                <>
                  <input className="input" maxLength={CATEGORY_NAME_MAX} value={editName} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveRename(c.id)} aria-label="Novo nome" autoFocus />
                  <button type="button" className="btn-primary" onClick={() => saveRename(c.id)}>Salvar</button>
                  <button type="button" className="btn-ghost" onClick={() => setEditingId(null)}>Cancelar</button>
                </>
              ) : (
                <>
                  <span className={`${categoryColorClass(c.name)} flex min-w-0 items-center gap-2`}>
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-(--cat-dot)" />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button type="button" className="btn-ghost" onClick={() => { setEditingId(c.id); setEditName(c.name) }}>Renomear</button>
                    {!c.isFallback && (
                      <button type="button" className="btn-danger" onClick={() => remove(c.id, c.name)}>Remover</button>
                    )}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <input className="input" maxLength={CATEGORY_NAME_MAX} value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCategory()} placeholder="Nova categoria" aria-label="Nova categoria" />
          <button type="button" className="btn-primary" onClick={addCategory}>Adicionar</button>
        </div>
      </section>

      {legacy && (
        <section className="card space-y-3 border-blue-300 night:border-blue-800">
          <h2 className="font-semibold">Dados deste navegador</h2>
          <p className="muted">
            Encontrei {legacy.expenses.length} gastos e {legacy.planned.length} planejados salvos só neste aparelho. Envie para a sua conta para vê-los em todos os dispositivos. Nada é apagado daqui.{data.cars.length > 1 && importCarName && <> Os itens entram em &quot;{importCarName}&quot; (escolha em Backup dos dados, abaixo).</>}
          </p>
          <button type="button" className="btn-primary" onClick={migrateLegacy} disabled={busy}>{busy ? 'Enviando…' : 'Enviar para minha conta'}</button>
        </section>
      )}

      {migratedCopy && !legacy && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Cópia dos dados antigos</h2>
          <p className="muted">Depois do envio, este navegador guardou uma cópia em texto dos dados antigos (as fotos antigas deste aparelho não entram aqui e não são apagadas). É a única volta caso algo tenha ficado de fora do envio, então só apague depois de conferir tudo na sua conta.</p>
          <button
            type="button"
            className="btn-outline"
            onClick={() => {
              if (!window.confirm('Apagar a cópia dos dados antigos deste navegador? Os dados da sua conta não são afetados.')) return
              clearMigratedCopy()
              setMigratedCopy(false)
            }}
          >
            Apagar a cópia deste navegador
          </button>
        </section>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Relatório para venda</h2>
        <p className="muted">
          Monte um PDF com o histórico{activeCar ? ` de ${activeCar.name}` : ' do carro em uso'} para mostrar a um comprador. Você escolhe quais gastos entram e quais fotos de nota aparecem. O PDF sai do seu aparelho: nada vira link público.
        </p>
        <button type="button" className="btn-outline" onClick={() => { setReportN((n) => n + 1); setReportOpen(true) }} disabled={data.expenses.length === 0}>Montar relatório</button>
        {data.expenses.length === 0 && <p className="muted">Registre gastos neste carro para poder montar o relatório.</p>}
      </section>

      {reportOpen && (
        <ErrorBoundary key={reportN} message="Não foi possível abrir o relatório. Verifique a conexão e tente de novo.">
          <Suspense fallback={null}>
            <SaleReport car={activeCar} categories={data.categories} expenses={data.expenses} onClose={() => setReportOpen(false)} />
          </Suspense>
        </ErrorBoundary>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Backup dos dados</h2>
        <p className="muted">Seus dados ficam na nuvem. O backup JSON é uma cópia extra (sem as fotos). Importar adiciona ao que já existe, sem apagar nada.{data.cars.length === 1 && importCarName && <> Itens de backups sem carro entram em &quot;{importCarName}&quot;.</>}</p>
        {data.cars.length > 1 && (
          <div>
            <label className="label" htmlFor="import-car">Itens sem carro entram em</label>
            <select id="import-car" className="input" value={importCarId ?? ''} onChange={(e) => setImportCar(e.target.value)} disabled={busy}>
              {data.cars.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <p className="muted mt-1">Vale para backups sem carro e para os dados antigos do navegador. Backups com carros casam pelo nome.</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-outline" onClick={exportJson}>Exportar JSON</button>
          <button type="button" className="btn-outline" onClick={() => fileRef.current?.click()} disabled={busy}>Importar JSON</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Conta</h2>
        <p className="muted">Conectado como {email}</p>
        {changingPassword ? (
          <PasswordForm
            onSuccess={({ othersSignedOut }) => {
              setChangingPassword(false)
              setMessage(
                othersSignedOut
                  ? 'Senha alterada com sucesso. Os outros aparelhos foram desconectados.'
                  : 'Senha alterada, mas não foi possível desconectar os outros aparelhos. Se desconfia de algum acesso, tente de novo: Alterar senha.',
                !othersSignedOut,
              )
              window.scrollTo({ top: 0 })
            }}
            onCancel={() => setChangingPassword(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-outline" onClick={() => setChangingPassword(true)}>Alterar senha</button>
            <button type="button" className="btn-outline" onClick={() => supabase.auth.signOut()}>Sair</button>
          </div>
        )}
      </section>
    </div>
  )
}
