import { useEffect, useState } from 'react';

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);

export function App() {
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [email, setEmail] = useState('admin@mvt.com.br');
  const [password, setPassword] = useState('admin123');
  const [me, setMe] = useState<any>(null);
  const [tab, setTab] = useState('dashboard');
  const [msg, setMsg] = useState('');
  const [okMsg, setOkMsg] = useState('');

  // Data states
  const [modules, setModules] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [stockBalances, setStockBalances] = useState<any[]>([]);
  const [stockMovements, setStockMovements] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [titles, setTitles] = useState<any[]>([]);
  const [cashMovements, setCashMovements] = useState<any[]>([]);
  const [cashBalance, setCashBalance] = useState(0);
  const [taxRules, setTaxRules] = useState<any[]>([]);
  const [coverage, setCoverage] = useState<any>(null);
  const [fiscalDocs, setFiscalDocs] = useState<any[]>([]);
  const [importBatches, setImportBatches] = useState<any[]>([]);
  const [importConf, setImportConf] = useState<any>(null);
  const [reportSummary, setReportSummary] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [companyForm, setCompanyForm] = useState({ razao_social: '', nome_fantasia: '', cnpj: '', regime_tributario: 'SIMPLES_NACIONAL', uf: 'SP', codigo_ibge_municipio: '3550308' });
  const [branchForm, setBranchForm] = useState({ code: '', name: '', cnpj: '', uf: 'SP', codigo_ibge_municipio: '3550308' });
  const [roles, setRoles] = useState<any[]>([]);
  const [allPerms, setAllPerms] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Form states
  const [partnerForm, setPartnerForm] = useState({ tipo_pessoa: 'PF', nome_razao: '', cpf_cnpj: '', email: '', telefone: '', cidade: '', uf: 'SP', is_cliente: true, is_fornecedor: false });
  const [itemForm, setItemForm] = useState({ tipo: 'PRODUTO', sku: '', codigo_barras: '', nome: '', unidade: 'UN', custo: '0', preco: '0', ncm: '', cest: '', origem: '0', codigo_lc116: '', aliquota_iss: '0' });
  const [xmlForm, setXmlForm] = useState({ xmlContent: '', totalAmount: '0' });
  const [stockForm, setStockForm] = useState({ itemId: '', type: 'ENTRADA', quantity: '1', reason: '' });
  const [saleForm, setSaleForm] = useState({ partnerId: '', itemId: '', quantity: '1', unitPrice: '', payMethod: 'PIX', payAmount: '', installments: '1' });
  const [settleForm, setSettleForm] = useState<{ titleId: number | null; amount: string; interest: string; fine: string; discount: string; paymentMethod: string }>({ titleId: null, amount: '', interest: '0', fine: '0', discount: '0', paymentMethod: 'PIX' });
  const [finFilter, setFinFilter] = useState({ type: '', status: '' });
  const [cart, setCart] = useState<{ itemId: number; nome: string; quantity: number; unitPrice: number }[]>([]);
  const [pdvPayments, setPdvPayments] = useState<{ method: string; amount: number; installments: number }[]>([]);
  const [pdvDiscount, setPdvDiscount] = useState('0');
  const [nfseForm, setNfseForm] = useState({ partnerId: '', serviceDesc: '', codigoLc116: '01.07', aliquotaIss: '2', totalAmount: '500', saleId: '' });
  const [transferForm, setTransferForm] = useState({ amount: '', description: '' });
  const [taxForm, setTaxForm] = useState({ regime: 'SIMPLES_NACIONAL', operation_type: 'VENDA_MERCADORIA', uf_origin: 'SP', uf_dest: 'SP', cfop: '5102', cst_csosn: '102', aliquota_icms: '0', aliquota_ibs: '0', aliquota_cbs: '0', aliquota_is: '0' });
  const [fiscalCfg, setFiscalCfg] = useState({ ambiente: 'HOMOLOGACAO', certBase64: '', certValidUntil: '2027-12-31', cscId: '', cscToken: '', nfseRegime: 'NACIONAL' });
  const [emitForm, setEmitForm] = useState({ saleId: '', totalAmount: '100', simulateTimeout: false, contingencia: false });
  const [importForm, setImportForm] = useState({ entityType: 'CLIENTES', fileName: 'dados.json', mode: 'HISTORICO', rawJson: '[{"cpf_cnpj":"99988877766","nome_razao":"Cliente Importado"}]' });
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', roleId: '' });
  const [newRoleName, setNewRoleName] = useState('');

  const notify = (text: string, isErr = false) => {
    if (isErr) { setMsg(text); setOkMsg(''); }
    else { setOkMsg(text); setMsg(''); }
  };

  const cancelWithPassword = async (endpoint: string, reload: () => Promise<void>) => {
    const reason = window.prompt('Informe o motivo do cancelamento:');
    if (!reason) return;
    const pwd = window.prompt('Confirme sua senha de usuário com permissão para cancelar:');
    if (!pwd) return;
    try {
      await api(endpoint, { method: 'POST', body: JSON.stringify({ reason, password: pwd }) });
      notify('Cancelamento realizado com sucesso!');
      await reload();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  const api = async (path: string, opts: RequestInit = {}) => {
    const res = await fetch(`/api${path}`, {
      ...opts,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erro na requisição');
    return data;
  };

  const loadContext = async () => {
    try {
      setMe(await api('/auth/me'));
      setModules(await api('/modules'));
      setAuthenticated(true);
    } catch {
      setAuthenticated(false);
    }
  };

  useEffect(() => { loadContext(); }, []);

  const loadTab = async (t: string) => {
    if (!authenticated) return;
    setMsg(''); setOkMsg('');
    try {
      if (t === '/parceiros') setPartners(await api('/clientes-fornecedores'));
      if (t === '/catalogo') setCatalog(await api('/produtos-servicos'));
      if (t === '/compras') setPurchases(await api('/compras'));
      if (t === '/estoque') {
        setStockBalances(await api('/estoque/saldos'));
        setStockMovements(await api('/estoque/movimentacoes'));
        setCatalog(await api('/produtos-servicos?tipo=PRODUTO'));
      }
      if (t === '/vendas') {
        setSales(await api('/vendas-pdv'));
        setPartners(await api('/clientes-fornecedores?tipo=cliente'));
        setCatalog(await api('/produtos-servicos'));
      }
      if (t === '/financeiro') setTitles(await api('/financeiro/titulos'));
      if (t === '/caixa-bancos') {
        setCashMovements(await api('/caixa-bancos/movimentos'));
        const s = await api('/caixa-bancos/saldo');
        setCashBalance(s.saldoLiquido);
      }
      if (t === '/tributacao') setTaxRules(await api('/tributacao/regras'));
      if (t === '/fiscal/cobertura') setCoverage(await api('/fiscal-compartilhado/cobertura'));
      if (t === '/fiscal/nfe' || t === '/fiscal/nfce' || t === '/fiscal/nfse') {
        setFiscalDocs(await api('/fiscal-compartilhado/documentos'));
        if (t === '/fiscal/nfse') {
          setPartners(await api('/clientes-fornecedores?tipo=cliente'));
          setCatalog(await api('/produtos-servicos?tipo=SERVICO'));
        }
      }
      if (t === '/importacao') {
        setImportBatches(await api('/importacao/lotes'));
        setImportConf(await api('/importacao/conferencia'));
      }
      if (t === '/relatorios') setReportSummary(await api('/relatorios/resumo'));
      if (t === '/admin/usuarios') {
        setUsers(await api('/users'));
        setRoles(await api('/roles'));
        setAllPerms(await api('/permissions'));
      }
      if (t === '/admin/empresas') {
        setCompanies(await api('/companies'));
        setBranches(await api('/branches'));
      }
      if (t === '/admin/auditoria') setAuditLogs(await api('/audit'));
    } catch (e: any) {
      notify(e.message, true);
    }
  };

  useEffect(() => { if (authenticated) loadTab(tab); }, [tab, authenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAuthenticated(true);
      await loadContext();
    } catch (err: any) {
      notify(err.message, true);
    }
  };

  if (!authenticated) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', background: '#0f172a' }}>
        <form onSubmit={handleLogin} className="card" style={{ width: 360 }}>
          <h2 style={{ marginTop: 0 }}>MVT-SISTEMA ERP</h2>
          <p style={{ color: '#475569', fontSize: '0.9rem' }}>Acesse sua empresa e filial</p>
          {msg && <p style={{ color: '#dc2626', fontSize: '0.85rem' }}>{msg}</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Senha" />
            <button className="btn" type="submit">Entrar</button>
          </div>
        </form>
      </div>
    );
  }

  const menuItems = (me?.activeModules || [])
    .flatMap((m: any) => m.menuEntries || [])
    .filter((e: any) => !e.quickAction)
    .sort((a: any, b: any) => a.order - b.order);

  return (
    <div className="layout">
      <aside className="sidebar">
        <h2>MVT-SISTEMA</h2>
        <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginBottom: 16 }}>
          {me?.company?.nome_fantasia} • {me?.branch?.name}
        </div>
        <button className={`nav-btn ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>
          Visão Geral
        </button>
        {menuItems.map((item: any) => (
          <button
            key={item.id}
            className={`nav-btn ${tab === item.path ? 'active' : ''}`}
            onClick={() => setTab(item.path)}
          >
            {item.label}
          </button>
        ))}
        <button className="nav-btn" style={{ marginTop: 24, color: '#f87171' }} onClick={async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); setAuthenticated(false); setMe(null); }}>
          Sair
        </button>
      </aside>

      <main className="main">
        <div className="topbar">
          <div className="quick-actions">
            <button className="btn" onClick={() => setTab('/vendas')}>+ Nova venda</button>
            <button className="btn btn-secondary" onClick={() => setTab('/financeiro')}>Receber</button>
            <button className="btn btn-secondary" onClick={() => setTab('/financeiro')}>Pagar</button>
            <button className="btn btn-secondary" onClick={() => setTab('/fiscal/nfe')}>Emitir nota</button>
            <button className="btn btn-secondary" onClick={() => setTab('/importacao')}>Importar dados</button>
          </div>
          <span style={{ fontSize: '0.85rem', color: '#475569' }}>{me?.user?.name}</span>
        </div>

        {msg && <div className="card" style={{ borderLeft: '4px solid #dc2626', color: '#991b1b' }}>{msg}</div>}
        {okMsg && <div className="card" style={{ borderLeft: '4px solid #16a34a', color: '#166534' }}>{okMsg}</div>}

        {tab === 'dashboard' && (
          <div className="grid">
            <div className="card">
              <div style={{ color: '#64748b', fontSize: '0.85rem' }}>Módulos Ativos</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{me?.activeModules?.length || 0} / 15</div>
            </div>
            <div className="card">
              <div style={{ color: '#64748b', fontSize: '0.85rem' }}>Regime Tributário</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 600, marginTop: 6 }}>{me?.company?.regime_tributario}</div>
            </div>
            <div className="card">
              <div style={{ color: '#64748b', fontSize: '0.85rem' }}>UF / Município IBGE</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 600, marginTop: 6 }}>{me?.branch?.uf} • {me?.branch?.codigo_ibge_municipio}</div>
            </div>
          </div>
        )}

        {tab === '/parceiros' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Clientes e Fornecedores</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/clientes-fornecedores', { method: 'POST', body: JSON.stringify(partnerForm) });
                notify('Cadastro salvo com sucesso!');
                setPartnerForm({ ...partnerForm, nome_razao: '', cpf_cnpj: '', email: '', telefone: '' });
                setPartners(await api('/clientes-fornecedores'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, marginBottom: 16 }}>
              <select value={partnerForm.tipo_pessoa} onChange={(e) => setPartnerForm({ ...partnerForm, tipo_pessoa: e.target.value })}>
                <option value="PF">Pessoa Física (PF)</option>
                <option value="PJ">Pessoa Jurídica (PJ)</option>
              </select>
              <input placeholder="Nome / Razão Social *" value={partnerForm.nome_razao} onChange={(e) => setPartnerForm({ ...partnerForm, nome_razao: e.target.value })} required />
              <input placeholder="CPF / CNPJ *" value={partnerForm.cpf_cnpj} onChange={(e) => setPartnerForm({ ...partnerForm, cpf_cnpj: e.target.value })} required />
              <input placeholder="E-mail" value={partnerForm.email} onChange={(e) => setPartnerForm({ ...partnerForm, email: e.target.value })} />
              <input placeholder="Telefone" value={partnerForm.telefone} onChange={(e) => setPartnerForm({ ...partnerForm, telefone: e.target.value })} />
              <input placeholder="Cidade" value={partnerForm.cidade} onChange={(e) => setPartnerForm({ ...partnerForm, cidade: e.target.value })} />
              <input placeholder="UF" maxLength={2} value={partnerForm.uf} onChange={(e) => setPartnerForm({ ...partnerForm, uf: e.target.value.toUpperCase() })} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={partnerForm.is_cliente} onChange={(e) => setPartnerForm({ ...partnerForm, is_cliente: e.target.checked })} /> Cliente</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={partnerForm.is_fornecedor} onChange={(e) => setPartnerForm({ ...partnerForm, is_fornecedor: e.target.checked })} /> Fornecedor</label>
              <button className="btn" type="submit">Salvar Cadastro</button>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Tipo</th><th>Nome/Razão</th><th>CPF/CNPJ</th><th>Papel</th><th>UF</th></tr></thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.id}><td>#{p.id}</td><td>{p.tipo_pessoa}</td><td>{p.nome_razao}</td><td>{p.cpf_cnpj}</td><td>{p.is_cliente ? 'Cliente ' : ''}{p.is_fornecedor ? 'Fornecedor' : ''}</td><td>{p.uf}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === '/catalogo' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Produtos e Serviços</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/produtos-servicos', { method: 'POST', body: JSON.stringify(itemForm) });
                notify('Item cadastrado!');
                setItemForm({ ...itemForm, sku: '', nome: '', codigo_barras: '' });
                setCatalog(await api('/produtos-servicos'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8, marginBottom: 16 }}>
              <select value={itemForm.tipo} onChange={(e) => setItemForm({ ...itemForm, tipo: e.target.value })}>
                <option value="PRODUTO">Produto (Mercadoria)</option>
                <option value="SERVICO">Serviço</option>
              </select>
              <input placeholder="SKU *" value={itemForm.sku} onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} required />
              <input placeholder="Nome *" value={itemForm.nome} onChange={(e) => setItemForm({ ...itemForm, nome: e.target.value })} required />
              <input placeholder="Código de Barras (EAN)" value={itemForm.codigo_barras} onChange={(e) => setItemForm({ ...itemForm, codigo_barras: e.target.value })} />
              <input placeholder="Unidade (UN)" value={itemForm.unidade} onChange={(e) => setItemForm({ ...itemForm, unidade: e.target.value })} />
              <input type="number" step="0.01" placeholder="Custo (R$)" value={itemForm.custo} onChange={(e) => setItemForm({ ...itemForm, custo: e.target.value })} />
              <input type="number" step="0.01" placeholder="Preço Venda (R$)" value={itemForm.preco} onChange={(e) => setItemForm({ ...itemForm, preco: e.target.value })} />
              <input placeholder="NCM" value={itemForm.ncm} onChange={(e) => setItemForm({ ...itemForm, ncm: e.target.value })} />
              <input placeholder="CEST" value={itemForm.cest} onChange={(e) => setItemForm({ ...itemForm, cest: e.target.value })} />
              <input placeholder="LC 116 (Serviço)" value={itemForm.codigo_lc116} onChange={(e) => setItemForm({ ...itemForm, codigo_lc116: e.target.value })} />
              <button className="btn" type="submit">Salvar Item</button>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Tipo</th><th>SKU</th><th>Nome</th><th>Preço</th><th>NCM / LC116</th></tr></thead>
              <tbody>
                {catalog.map((c) => (
                  <tr key={c.id}><td>#{c.id}</td><td>{c.tipo}</td><td>{c.sku}</td><td>{c.nome}</td><td>{fmtBRL(c.preco)}</td><td>{c.ncm || c.codigo_lc116 || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === '/compras' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Compras e Entradas (Importação XML NF-e)</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/compras/xml-import', { method: 'POST', body: JSON.stringify(xmlForm) });
                notify('XML de entrada processado!');
                setPurchases(await api('/compras'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <textarea rows={3} placeholder="Cole o conteúdo XML da NF-e de entrada..." value={xmlForm.xmlContent} onChange={(e) => setXmlForm({ ...xmlForm, xmlContent: e.target.value })} required style={{ padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="number" step="0.01" placeholder="Valor Total (R$)" value={xmlForm.totalAmount} onChange={(e) => setXmlForm({ ...xmlForm, totalAmount: e.target.value })} />
                <button className="btn" type="submit">Importar XML de Entrada</button>
              </div>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Chave de Acesso</th><th>Total</th><th>Status</th></tr></thead>
              <tbody>{purchases.map((p) => <tr key={p.id}><td>#{p.id}</td><td>{p.access_key}</td><td>{fmtBRL(p.total_amount)}</td><td>{p.status}</td></tr>)}</tbody>
            </table>
          </div>
        )}

        {tab === '/estoque' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Estoque — Saldos e Ajustes</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/estoque/ajustes', { method: 'POST', body: JSON.stringify(stockForm) });
                notify('Movimentação de estoque registrada!');
                setStockBalances(await api('/estoque/saldos'));
                setStockMovements(await api('/estoque/movimentacoes'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              <select value={stockForm.itemId} onChange={(e) => setStockForm({ ...stockForm, itemId: e.target.value })} required>
                <option value="">Selecione o produto...</option>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.sku} - {c.nome}</option>)}
              </select>
              <select value={stockForm.type} onChange={(e) => setStockForm({ ...stockForm, type: e.target.value })}>
                <option value="ENTRADA">ENTRADA</option>
                <option value="SAIDA">SAÍDA</option>
                <option value="AJUSTE">AJUSTE</option>
              </select>
              <input type="number" step="0.01" placeholder="Qtd" value={stockForm.quantity} onChange={(e) => setStockForm({ ...stockForm, quantity: e.target.value })} required />
              <input placeholder="Justificativa *" value={stockForm.reason} onChange={(e) => setStockForm({ ...stockForm, reason: e.target.value })} required />
              <button className="btn" type="submit">Movimentar</button>
            </form>
            <table>
              <thead><tr><th>SKU</th><th>Produto</th><th>Depósito</th><th>Saldo</th></tr></thead>
              <tbody>{stockBalances.map((b, i) => <tr key={i}><td>{b.sku}</td><td>{b.nome}</td><td>{b.warehouse}</td><td><strong>{b.quantity} {b.unidade}</strong></td></tr>)}</tbody>
            </table>
            <h4 style={{ marginTop: 18 }}>Últimas Movimentações</h4>
            <table>
              <thead><tr><th>ID</th><th>Produto</th><th>Tipo</th><th>Qtd</th><th>Motivo</th></tr></thead>
              <tbody>{stockMovements.map((m) => <tr key={m.id}><td>#{m.id}</td><td>{m.nome}</td><td>{m.type}</td><td>{m.quantity}</td><td>{m.reason}</td></tr>)}</tbody>
            </table>
          </div>
        )}

        {tab === '/vendas' && (() => {
          const cartSubtotal = cart.reduce((acc, i) => acc + i.quantity * i.unitPrice, 0);
          const cartTotal = Math.max(0, cartSubtotal - Number(pdvDiscount || 0));
          const totalPaid = pdvPayments.reduce((acc, p) => acc + p.amount, 0);
          const remaining = Math.max(0, Number((cartTotal - totalPaid).toFixed(2)));
          return (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 16, marginBottom: 16 }}>
                <div className="card" style={{ marginBottom: 0 }}>
                  <h3 style={{ marginTop: 0 }}>PDV — Carrinho de Venda</h3>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                    <select style={{ flex: 2 }} value={saleForm.itemId} onChange={(e) => {
                      const it = catalog.find((c) => String(c.id) === e.target.value);
                      setSaleForm({ ...saleForm, itemId: e.target.value, unitPrice: it ? String(it.preco) : '' });
                    }}>
                      <option value="">Selecione produto ou serviço...</option>
                      {catalog.map((c) => <option key={c.id} value={c.id}>{c.sku} — {c.nome} ({fmtBRL(c.preco)})</option>)}
                    </select>
                    <input type="number" step="0.01" style={{ width: 80 }} placeholder="Qtd" value={saleForm.quantity} onChange={(e) => setSaleForm({ ...saleForm, quantity: e.target.value })} />
                    <input type="number" step="0.01" style={{ width: 100 }} placeholder="Unit. R$" value={saleForm.unitPrice} onChange={(e) => setSaleForm({ ...saleForm, unitPrice: e.target.value })} />
                    <button className="btn" type="button" onClick={() => {
                      const it = catalog.find((c) => String(c.id) === saleForm.itemId);
                      if (!it) return;
                      setCart([...cart, { itemId: it.id, nome: it.nome, quantity: Number(saleForm.quantity || 1), unitPrice: Number(saleForm.unitPrice || it.preco) }]);
                    }}>+ Adicionar</button>
                  </div>
                  <table>
                    <thead><tr><th>Item</th><th>Qtd</th><th>Unit.</th><th>Subtotal</th><th></th></tr></thead>
                    <tbody>
                      {cart.map((c, idx) => (
                        <tr key={idx}>
                          <td>{c.nome}</td><td>{c.quantity}</td><td>{fmtBRL(c.unitPrice)}</td><td><strong>{fmtBRL(c.quantity * c.unitPrice)}</strong></td>
                          <td><button className="btn btn-danger" style={{ padding: '4px 8px' }} onClick={() => setCart(cart.filter((_, i) => i !== idx))}>X</button></td>
                        </tr>
                      ))}
                      {cart.length === 0 && <tr><td colSpan={5} style={{ color: '#64748b', textAlign: 'center' }}>Nenhum item no carrinho</td></tr>}
                    </tbody>
                  </table>
                </div>

                <div className="card" style={{ marginBottom: 0 }}>
                  <h3 style={{ marginTop: 0 }}>Pagamento e Fechamento</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select value={saleForm.partnerId} onChange={(e) => setSaleForm({ ...saleForm, partnerId: e.target.value })}>
                      <option value="">Consumidor Final</option>
                      {partners.map((p) => <option key={p.id} value={p.id}>{p.nome_razao}</option>)}
                    </select>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Desconto (R$):</span>
                      <input type="number" step="0.01" style={{ width: 110 }} value={pdvDiscount} onChange={(e) => setPdvDiscount(e.target.value)} />
                    </div>
                    <div style={{ padding: 12, background: '#0f172a', color: '#fff', borderRadius: 8, display: 'flex', justifyContent: 'space-between', fontSize: '1.15rem' }}>
                      <span>Total:</span><strong>{fmtBRL(cartTotal)}</strong>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <select value={saleForm.payMethod} onChange={(e) => setSaleForm({ ...saleForm, payMethod: e.target.value })}>
                        <option value="PIX">PIX</option><option value="DINHEIRO">DINHEIRO</option><option value="CARTAO">CARTÃO</option><option value="PRAZO">A PRAZO</option><option value="BOLETO">BOLETO</option>
                      </select>
                      <input type="number" step="0.01" style={{ width: 100 }} placeholder={String(remaining)} value={saleForm.payAmount} onChange={(e) => setSaleForm({ ...saleForm, payAmount: e.target.value })} />
                      <input type="number" min="1" style={{ width: 65 }} placeholder="Parc." value={saleForm.installments} onChange={(e) => setSaleForm({ ...saleForm, installments: e.target.value })} />
                      <button className="btn btn-secondary" type="button" onClick={() => {
                        const amt = saleForm.payAmount ? Number(saleForm.payAmount) : remaining;
                        if (amt <= 0) return;
                        setPdvPayments([...pdvPayments, { method: saleForm.payMethod, amount: amt, installments: Number(saleForm.installments || 1) }]);
                        setSaleForm({ ...saleForm, payAmount: '' });
                      }}>+ Pagto</button>
                    </div>
                    {pdvPayments.map((p, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', background: '#f1f5f9', padding: '6px 10px', borderRadius: 6 }}>
                        <span>{p.method} ({p.installments}x)</span>
                        <strong>{fmtBRL(p.amount)}</strong>
                      </div>
                    ))}
                    <div style={{ fontSize: '0.85rem', color: remaining > 0 ? '#dc2626' : '#16a34a' }}>
                      {remaining > 0 ? `Falta informar: ${fmtBRL(remaining)}` : 'Pagamento completo!'}
                    </div>
                    <button className="btn" disabled={cart.length === 0 || remaining > 0} onClick={async () => {
                      try {
                        await api('/vendas-pdv', {
                          method: 'POST',
                          body: JSON.stringify({
                            partnerId: saleForm.partnerId ? Number(saleForm.partnerId) : undefined,
                            discountAmount: Number(pdvDiscount || 0),
                            items: cart.map((c) => ({ itemId: c.itemId, quantity: c.quantity, unitPrice: c.unitPrice })),
                            payments: pdvPayments,
                          }),
                        });
                        notify('Venda finalizada com sucesso!');
                        setCart([]); setPdvPayments([]); setPdvDiscount('0');
                        setSales(await api('/vendas-pdv'));
                      } catch (err: any) { notify(err.message, true); }
                    }}>Finalizar Venda</button>
                  </div>
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Vendas Recentes</h3>
                <table>
                  <thead><tr><th>#</th><th>Cliente</th><th>Total</th><th>Pago</th><th>A Receber</th><th>Comercial</th><th>Fiscal</th><th>Ação</th></tr></thead>
                  <tbody>
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td>#{s.id}</td><td>{s.partner_name || 'Consumidor Final'}</td><td>{fmtBRL(s.total_amount)}</td><td>{fmtBRL(s.paid_amount)}</td><td>{fmtBRL(s.receivable_amount)}</td>
                        <td><span className="badge badge-ok">{s.commercial_status}</span></td><td><span className="badge badge-warn">{s.fiscal_status}</span></td>
                        <td>{s.commercial_status !== 'CANCELADA' && <button className="btn btn-danger" style={{ padding: '4px 8px' }} onClick={() => cancelWithPassword(`/vendas-pdv/${s.id}/cancelar`, async () => setSales(await api('/vendas-pdv')))}>Cancelar</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {tab === '/financeiro' && (() => {
          const totalReceber = titles.filter((t) => t.type === 'RECEBER' && t.status !== 'ESTORNADO').reduce((a, t) => a + t.open_balance, 0);
          const totalPagar = titles.filter((t) => t.type === 'PAGAR' && t.status !== 'ESTORNADO').reduce((a, t) => a + t.open_balance, 0);
          const filtered = titles.filter((t) => (!finFilter.type || t.type === finFilter.type) && (!finFilter.status || t.status === finFilter.status));
          return (
            <div>
              <div className="grid">
                <div className="card"><div style={{ color: '#64748b', fontSize: '0.85rem' }}>A Receber (Aberto)</div><strong style={{ fontSize: '1.4rem', color: '#16a34a' }}>{fmtBRL(totalReceber)}</strong></div>
                <div className="card"><div style={{ color: '#64748b', fontSize: '0.85rem' }}>A Pagar (Aberto)</div><strong style={{ fontSize: '1.4rem', color: '#dc2626' }}>{fmtBRL(totalPagar)}</strong></div>
                <div className="card"><div style={{ color: '#64748b', fontSize: '0.85rem' }}>Saldo Previsto</div><strong style={{ fontSize: '1.4rem' }}>{fmtBRL(totalReceber - totalPagar)}</strong></div>
              </div>
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  <h3 style={{ margin: 0 }}>Títulos Financeiros</h3>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <select value={finFilter.type} onChange={(e) => setFinFilter({ ...finFilter, type: e.target.value })}>
                      <option value="">Todos os Tipos</option><option value="RECEBER">A Receber</option><option value="PAGAR">A Pagar</option>
                    </select>
                    <select value={finFilter.status} onChange={(e) => setFinFilter({ ...finFilter, status: e.target.value })}>
                      <option value="">Todos os Status</option><option value="ABERTO">ABERTO</option><option value="PARCIAL">PARCIAL</option><option value="QUITADO">QUITADO</option>
                    </select>
                  </div>
                </div>
                {settleForm.titleId && (
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await api(`/financeiro/titulos/${settleForm.titleId}/baixar`, {
                        method: 'POST',
                        body: JSON.stringify({ amount: Number(settleForm.amount), interest: Number(settleForm.interest || 0), fine: Number(settleForm.fine || 0), discount: Number(settleForm.discount || 0), paymentMethod: settleForm.paymentMethod }),
                      });
                      notify('Baixa realizada!');
                      setSettleForm({ titleId: null, amount: '', interest: '0', fine: '0', discount: '0', paymentMethod: 'PIX' });
                      setTitles(await api('/financeiro/titulos'));
                    } catch (err: any) { notify(err.message, true); }
                  }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, padding: 12, background: '#f1f5f9', borderRadius: 8, alignItems: 'center' }}>
                    <strong>Baixar Título #{settleForm.titleId}:</strong>
                    <input type="number" step="0.01" style={{ width: 100 }} placeholder="Principal" value={settleForm.amount} onChange={(e) => setSettleForm({ ...settleForm, amount: e.target.value })} required />
                    <input type="number" step="0.01" style={{ width: 80 }} placeholder="Juros" value={settleForm.interest} onChange={(e) => setSettleForm({ ...settleForm, interest: e.target.value })} />
                    <input type="number" step="0.01" style={{ width: 80 }} placeholder="Multa" value={settleForm.fine} onChange={(e) => setSettleForm({ ...settleForm, fine: e.target.value })} />
                    <input type="number" step="0.01" style={{ width: 80 }} placeholder="Desconto" value={settleForm.discount} onChange={(e) => setSettleForm({ ...settleForm, discount: e.target.value })} />
                    <select value={settleForm.paymentMethod} onChange={(e) => setSettleForm({ ...settleForm, paymentMethod: e.target.value })}>
                      <option value="PIX">PIX</option><option value="DINHEIRO">DINHEIRO</option><option value="BOLETO">BOLETO</option>
                    </select>
                    <button className="btn" type="submit">Confirmar Baixa</button>
                    <button className="btn btn-secondary" type="button" onClick={() => setSettleForm({ ...settleForm, titleId: null })}>Cancelar</button>
                  </form>
                )}
                <table>
                  <thead><tr><th>#</th><th>Tipo</th><th>Descrição</th><th>Categoria / CC</th><th>Original</th><th>Aberto</th><th>Vencimento</th><th>Status</th><th>Ação</th></tr></thead>
                  <tbody>
                    {filtered.map((t) => (
                      <tr key={t.id}>
                        <td>#{t.id}</td><td>{t.type}</td><td>{t.description}</td><td>{t.categoria} / {t.centro_custo}</td>
                        <td>{fmtBRL(t.original_amount)}</td><td><strong>{fmtBRL(t.open_balance)}</strong></td><td>{t.due_date}</td>
                        <td><span className={`badge ${t.status === 'QUITADO' ? 'badge-ok' : 'badge-warn'}`}>{t.status}</span></td>
                        <td>{t.open_balance > 0 && <button className="btn" onClick={() => setSettleForm({ titleId: t.id, amount: String(t.open_balance), interest: '0', fine: '0', discount: '0', paymentMethod: 'PIX' })}>Baixar</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {tab === '/caixa-bancos' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Caixa e Bancos — Saldo Líquido: {fmtBRL(cashBalance)}</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/caixa-bancos/transferencia-propria', { method: 'POST', body: JSON.stringify(transferForm) });
                notify('Transferência própria registrada!');
                setTransferForm({ amount: '', description: '' });
                setCashMovements(await api('/caixa-bancos/movimentos'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input type="number" step="0.01" placeholder="Valor (R$)" value={transferForm.amount} onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })} required />
              <input placeholder="Descrição da transferência própria" value={transferForm.description} onChange={(e) => setTransferForm({ ...transferForm, description: e.target.value })} />
              <button className="btn" type="submit">Registrar Transferência Própria</button>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Tipo</th><th>Forma</th><th>Valor</th><th>Descrição</th></tr></thead>
              <tbody>{cashMovements.map((m) => <tr key={m.id}><td>#{m.id}</td><td>{m.type}</td><td>{m.payment_method}</td><td>{fmtBRL(m.amount)}</td><td>{m.description}</td></tr>)}</tbody>
            </table>
          </div>
        )}

        {tab === '/tributacao' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Tributação (ICMS, PIS/COFINS, ISS, IBS, CBS e IS)</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/tributacao/regras', { method: 'POST', body: JSON.stringify(taxForm) });
                notify('Regra tributária salva!');
                setTaxRules(await api('/tributacao/regras'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 16 }}>
              <select value={taxForm.regime} onChange={(e) => setTaxForm({ ...taxForm, regime: e.target.value })}>
                <option value="SIMPLES_NACIONAL">Simples Nacional</option><option value="LUCRO_PRESUMIDO">Lucro Presumido</option><option value="LUCRO_REAL">Lucro Real</option>
              </select>
              <input placeholder="CFOP" value={taxForm.cfop} onChange={(e) => setTaxForm({ ...taxForm, cfop: e.target.value })} />
              <input placeholder="CST / CSOSN" value={taxForm.cst_csosn} onChange={(e) => setTaxForm({ ...taxForm, cst_csosn: e.target.value })} />
              <input type="number" step="0.01" placeholder="% ICMS" value={taxForm.aliquota_icms} onChange={(e) => setTaxForm({ ...taxForm, aliquota_icms: e.target.value })} />
              <input type="number" step="0.01" placeholder="% IBS" value={taxForm.aliquota_ibs} onChange={(e) => setTaxForm({ ...taxForm, aliquota_ibs: e.target.value })} />
              <input type="number" step="0.01" placeholder="% CBS" value={taxForm.aliquota_cbs} onChange={(e) => setTaxForm({ ...taxForm, aliquota_cbs: e.target.value })} />
              <button className="btn" type="submit">Salvar Regra</button>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Regime</th><th>CFOP</th><th>CST/CSOSN</th><th>ICMS %</th><th>IBS %</th><th>CBS %</th></tr></thead>
              <tbody>{taxRules.map((r) => <tr key={r.id}><td>#{r.id}</td><td>{r.regime}</td><td>{r.cfop}</td><td>{r.cst_csosn}</td><td>{r.aliquota_icms}%</td><td>{r.aliquota_ibs}%</td><td>{r.aliquota_cbs}%</td></tr>)}</tbody>
            </table>
          </div>
        )}

        {tab === '/fiscal/config' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Configuração Fiscal do Estabelecimento</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/fiscal-compartilhado/estabelecimento', { method: 'POST', body: JSON.stringify(fiscalCfg) });
                notify('Configuração fiscal salva e criptografada!');
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              <select value={fiscalCfg.ambiente} onChange={(e) => setFiscalCfg({ ...fiscalCfg, ambiente: e.target.value })}>
                <option value="HOMOLOGACAO">HOMOLOGAÇÃO</option><option value="PRODUCAO">PRODUÇÃO</option>
              </select>
              <input placeholder="Certificado A1 (Base64)" value={fiscalCfg.certBase64} onChange={(e) => setFiscalCfg({ ...fiscalCfg, certBase64: e.target.value })} />
              <input type="date" value={fiscalCfg.certValidUntil} onChange={(e) => setFiscalCfg({ ...fiscalCfg, certValidUntil: e.target.value })} />
              <input placeholder="CSC ID (NFC-e)" value={fiscalCfg.cscId} onChange={(e) => setFiscalCfg({ ...fiscalCfg, cscId: e.target.value })} />
              <input placeholder="CSC Token (NFC-e)" value={fiscalCfg.cscToken} onChange={(e) => setFiscalCfg({ ...fiscalCfg, cscToken: e.target.value })} />
              <button className="btn" type="submit">Salvar Configuração</button>
            </form>
          </div>
        )}

        {(tab === '/fiscal/nfe' || tab === '/fiscal/nfce') && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Emissor {tab.replace('/fiscal/', '').toUpperCase()}</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                const endpoint = tab === '/fiscal/nfe' ? '/nfe/emitir' : '/nfce/emitir';
                await api(endpoint, { method: 'POST', body: JSON.stringify(emitForm) });
                notify('Solicitação fiscal processada!');
                setFiscalDocs(await api('/fiscal-compartilhado/documentos'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
              <input placeholder="ID da Venda (opcional)" value={emitForm.saleId} onChange={(e) => setEmitForm({ ...emitForm, saleId: e.target.value })} />
              <input type="number" step="0.01" placeholder="Valor Total (R$)" value={emitForm.totalAmount} onChange={(e) => setEmitForm({ ...emitForm, totalAmount: e.target.value })} required />
              {tab === '/fiscal/nfe' && <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={emitForm.simulateTimeout} onChange={(e) => setEmitForm({ ...emitForm, simulateTimeout: e.target.checked })} /> Simular Timeout</label>}
              {tab === '/fiscal/nfce' && <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={emitForm.contingencia} onChange={(e) => setEmitForm({ ...emitForm, contingencia: e.target.checked })} /> Contingência</label>}
              <button className="btn" type="submit">Emitir Documento</button>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Modelo</th><th>Ambiente</th><th>Valor</th><th>Protocolo</th><th>Status</th><th>Ação</th></tr></thead>
              <tbody>
                {fiscalDocs.map((d) => (
                  <tr key={d.id}>
                    <td>#{d.id}</td><td>{d.modelo}</td><td>{d.ambiente}</td><td>{fmtBRL(d.total_amount)}</td><td>{d.protocolo || '—'}</td>
                    <td><span className={`badge ${d.status === 'AUTORIZADA' ? 'badge-ok' : 'badge-warn'}`}>{d.status}</span></td>
                    <td>{d.status === 'TIMEOUT_CONSULTA' && d.modelo === '55' && <button className="btn" onClick={async () => { await api(`/nfe/${d.id}/consultar`, { method: 'POST' }); setFiscalDocs(await api('/fiscal-compartilhado/documentos')); }}>Consultar</button>} <a className="btn btn-secondary" href={`/api/fiscal-compartilhado/documentos/${d.id}/pdf`} target="_blank" rel="noreferrer">PDF</a> {d.status !== 'CANCELADA' && <button className="btn btn-danger" style={{ padding: '4px 8px' }} onClick={() => cancelWithPassword(`/${d.modelo === '55' ? 'nfe' : 'nfce'}/${d.id}/cancelar`, async () => setFiscalDocs(await api('/fiscal-compartilhado/documentos')))}>Cancelar</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === '/fiscal/nfse' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Emissor de NFS-e (Nota Fiscal de Serviços)</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/nfse/emitir', { method: 'POST', body: JSON.stringify(nfseForm) });
                notify('NFS-e emitida com sucesso!');
                setFiscalDocs(await api('/fiscal-compartilhado/documentos'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 16 }}>
              <select value={nfseForm.partnerId} onChange={(e) => setNfseForm({ ...nfseForm, partnerId: e.target.value })} required>
                <option value="">Selecione o Cliente (Tomador) *</option>
                {partners.map((p) => <option key={p.id} value={p.id}>{p.nome_razao} ({p.cpf_cnpj})</option>)}
              </select>
              <select onChange={(e) => {
                const srv = catalog.find((c) => String(c.id) === e.target.value);
                if (srv) setNfseForm({ ...nfseForm, serviceDesc: srv.nome, codigoLc116: srv.codigo_lc116 || '01.07', aliquotaIss: String(srv.aliquota_iss || 2), totalAmount: String(srv.preco || 0) });
              }}>
                <option value="">Preencher de um serviço cadastrado...</option>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.nome} ({fmtBRL(c.preco)})</option>)}
              </select>
              <input placeholder="Código LC 116 (ex: 01.07)" value={nfseForm.codigoLc116} onChange={(e) => setNfseForm({ ...nfseForm, codigoLc116: e.target.value })} required />
              <input type="number" step="0.01" placeholder="Alíquota ISS (%)" value={nfseForm.aliquotaIss} onChange={(e) => setNfseForm({ ...nfseForm, aliquotaIss: e.target.value })} />
              <input type="number" step="0.01" placeholder="Valor do Serviço (R$) *" value={nfseForm.totalAmount} onChange={(e) => setNfseForm({ ...nfseForm, totalAmount: e.target.value })} required />
              <input placeholder="ID da Venda (opcional)" value={nfseForm.saleId} onChange={(e) => setNfseForm({ ...nfseForm, saleId: e.target.value })} />
              <textarea rows={2} style={{ gridColumn: '1 / -1', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} placeholder="Descrição detalhada do serviço prestado *" value={nfseForm.serviceDesc} onChange={(e) => setNfseForm({ ...nfseForm, serviceDesc: e.target.value })} required />
              <button className="btn" type="submit">Emitir NFS-e</button>
            </form>
            <table>
              <thead><tr><th>ID</th><th>Modelo</th><th>Ambiente</th><th>Valor</th><th>Protocolo</th><th>Status</th><th>Ações</th></tr></thead>
              <tbody>
                {fiscalDocs.filter((d) => d.modelo === 'NFSE').map((d) => (
                  <tr key={d.id}>
                    <td>#{d.id}</td><td>{d.modelo}</td><td>{d.ambiente}</td><td>{fmtBRL(d.total_amount)}</td><td>{d.protocolo || '—'}</td><td><span className="badge badge-ok">{d.status}</span></td>
                    <td><a className="btn btn-secondary" href={`/api/fiscal-compartilhado/documentos/${d.id}/pdf`} target="_blank" rel="noreferrer">PDF</a> {d.status !== 'CANCELADA' && <button className="btn btn-danger" style={{ padding: '4px 8px' }} onClick={() => cancelWithPassword(`/nfse/${d.id}/cancelar`, async () => setFiscalDocs(await api('/fiscal-compartilhado/documentos')))}>Cancelar</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === '/importacao' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Importação e Migração</h3>
            {importConf && (
              <div className="grid">
                <div className="card">Parceiros: <strong>{importConf.partnersCount}</strong></div>
                <div className="card">Itens Catálogo: <strong>{importConf.itemsCount}</strong></div>
                <div className="card">A Receber Aberto: <strong>{fmtBRL(importConf.totalAReceberAberto)}</strong></div>
              </div>
            )}
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                const rows = JSON.parse(importForm.rawJson);
                const r = await api('/importacao/executar', { method: 'POST', body: JSON.stringify({ entityType: importForm.entityType, fileName: importForm.fileName, mode: importForm.mode, rows }) });
                notify(`Lote #${r.batchId}: ${r.createdCount} criados, ${r.updatedCount} atualizados, ${r.ignoredCount} ignorados.`);
                setImportBatches(await api('/importacao/lotes'));
                setImportConf(await api('/importacao/conferencia'));
              } catch (err: any) { notify(err.message, true); }
            }} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <select value={importForm.entityType} onChange={(e) => setImportForm({ ...importForm, entityType: e.target.value })}>
                  <option value="CLIENTES">CLIENTES</option><option value="FORNECEDORES">FORNECEDORES</option><option value="PRODUTOS">PRODUTOS</option><option value="SERVICOS">SERVIÇOS</option><option value="FINANCEIRO">FINANCEIRO</option>
                </select>
                <select value={importForm.mode} onChange={(e) => setImportForm({ ...importForm, mode: e.target.value })}>
                  <option value="HISTORICO">Histórico Completo</option><option value="SALDO_ABERTURA">Saldo de Abertura</option>
                </select>
                <button className="btn" type="submit">Executar Importação</button>
              </div>
              <textarea rows={3} value={importForm.rawJson} onChange={(e) => setImportForm({ ...importForm, rawJson: e.target.value })} style={{ padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
            </form>
            <table>
              <thead><tr><th>Lote</th><th>Entidade</th><th>Arquivo</th><th>Criados</th><th>Ignorados</th><th>Erros</th></tr></thead>
              <tbody>{importBatches.map((b) => <tr key={b.id}><td>#{b.id}</td><td>{b.entity_type}</td><td>{b.file_name}</td><td>{b.created_count}</td><td>{b.ignored_count}</td><td>{b.error_count}</td></tr>)}</tbody>
            </table>
          </div>
        )}

        {tab === '/relatorios' && reportSummary && (
          <div className="grid">
            <div className="card"><div>Vendas Concluídas ({reportSummary.vendas.qtd})</div><strong>{fmtBRL(reportSummary.vendas.total)}</strong></div>
            <div className="card"><div>A Receber Aberto ({reportSummary.receberAberto.qtd})</div><strong>{fmtBRL(reportSummary.receberAberto.total)}</strong></div>
            <div className="card"><div>A Pagar Aberto ({reportSummary.pagarAberto.qtd})</div><strong>{fmtBRL(reportSummary.pagarAberto.total)}</strong></div>
          </div>
        )}

        {tab === '/modulos' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Central de Módulos</h3>
            <table>
              <thead><tr><th>Módulo</th><th>Versão</th><th>Dependências</th><th>Status</th><th>Ação</th></tr></thead>
              <tbody>
                {modules.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.name}</strong><div style={{ fontSize: '0.78rem', color: '#64748b' }}>{m.description}</div></td>
                    <td>{m.version}</td><td>{m.dependencies.join(', ') || '—'}</td>
                    <td><span className={`badge ${m.active ? 'badge-ok' : 'badge-warn'}`}>{m.active ? 'Ativo' : 'Inativo'}</span></td>
                    <td>{m.id !== 'admin' && <button className={`btn ${m.active ? 'btn-danger' : ''}`} onClick={async () => {
                      try {
                        if (m.active) await api(`/modules/${m.id}/deactivate`, { method: 'POST', body: JSON.stringify({}) });
                        else await api(`/modules/${m.id}/activate`, { method: 'POST', body: JSON.stringify({ activateDependencies: true }) });
                        await loadContext();
                      } catch (err: any) { notify(err.message, true); }
                    }}>{m.active ? 'Desativar' : 'Ativar'}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === '/admin/empresas' && (
          <div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Empresas</h3>
              <form onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('/companies', { method: 'POST', body: JSON.stringify(companyForm) });
                  notify('Empresa cadastrada com Matriz criada!');
                  setCompanyForm({ razao_social: '', nome_fantasia: '', cnpj: '', regime_tributario: 'SIMPLES_NACIONAL', uf: 'SP', codigo_ibge_municipio: '3550308' });
                  setCompanies(await api('/companies'));
                } catch (err: any) { notify(err.message, true); }
              }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, marginBottom: 14 }}>
                <input placeholder="Razão Social *" value={companyForm.razao_social} onChange={(e) => setCompanyForm({ ...companyForm, razao_social: e.target.value })} required />
                <input placeholder="Nome Fantasia *" value={companyForm.nome_fantasia} onChange={(e) => setCompanyForm({ ...companyForm, nome_fantasia: e.target.value })} required />
                <input placeholder="CNPJ *" value={companyForm.cnpj} onChange={(e) => setCompanyForm({ ...companyForm, cnpj: e.target.value })} required />
                <select value={companyForm.regime_tributario} onChange={(e) => setCompanyForm({ ...companyForm, regime_tributario: e.target.value })}>
                  <option value="SIMPLES_NACIONAL">Simples Nacional</option><option value="LUCRO_PRESUMIDO">Lucro Presumido</option><option value="LUCRO_REAL">Lucro Real</option>
                </select>
                <input placeholder="UF" maxLength={2} value={companyForm.uf} onChange={(e) => setCompanyForm({ ...companyForm, uf: e.target.value.toUpperCase() })} />
                <input placeholder="Cód. IBGE Município" value={companyForm.codigo_ibge_municipio} onChange={(e) => setCompanyForm({ ...companyForm, codigo_ibge_municipio: e.target.value })} />
                <button className="btn" type="submit">Cadastrar Empresa</button>
              </form>
              <table>
                <thead><tr><th>ID</th><th>Razão Social</th><th>Fantasia</th><th>CNPJ</th><th>Regime</th><th>UF</th></tr></thead>
                <tbody>{companies.map((c) => <tr key={c.id}><td>#{c.id}</td><td>{c.razao_social}</td><td>{c.nome_fantasia}</td><td>{c.cnpj}</td><td>{c.regime_tributario}</td><td>{c.uf}</td></tr>)}</tbody>
              </table>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>Filiais da Empresa Atual</h3>
              <form onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('/branches', { method: 'POST', body: JSON.stringify(branchForm) });
                  notify('Filial cadastrada!');
                  setBranchForm({ code: '', name: '', cnpj: '', uf: 'SP', codigo_ibge_municipio: '3550308' });
                  setBranches(await api('/branches'));
                } catch (err: any) { notify(err.message, true); }
              }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8, marginBottom: 14 }}>
                <input placeholder="Código (ex: 002) *" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} required />
                <input placeholder="Nome da Filial *" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} required />
                <input placeholder="CNPJ *" value={branchForm.cnpj} onChange={(e) => setBranchForm({ ...branchForm, cnpj: e.target.value })} required />
                <input placeholder="UF" maxLength={2} value={branchForm.uf} onChange={(e) => setBranchForm({ ...branchForm, uf: e.target.value.toUpperCase() })} />
                <input placeholder="Cód. IBGE" value={branchForm.codigo_ibge_municipio} onChange={(e) => setBranchForm({ ...branchForm, codigo_ibge_municipio: e.target.value })} />
                <button className="btn" type="submit">Cadastrar Filial</button>
              </form>
              <table>
                <thead><tr><th>ID</th><th>Código</th><th>Nome</th><th>CNPJ</th><th>UF / IBGE</th><th>Matriz</th></tr></thead>
                <tbody>{branches.map((b) => <tr key={b.id}><td>#{b.id}</td><td>{b.code}</td><td>{b.name}</td><td>{b.cnpj}</td><td>{b.uf} / {b.codigo_ibge_municipio}</td><td>{b.is_matriz ? 'Sim' : 'Não'}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        )}

        {tab === '/admin/usuarios' && (
          <div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Usuários</h3>
              <form onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api('/users', { method: 'POST', body: JSON.stringify({ ...newUser, roleId: newUser.roleId ? Number(newUser.roleId) : undefined }) });
                  setNewUser({ name: '', email: '', password: '', roleId: '' });
                  setUsers(await api('/users'));
                } catch (err: any) { notify(err.message, true); }
              }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                <input placeholder="Nome" value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} required />
                <input placeholder="E-mail" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} required />
                <input type="password" placeholder="Senha" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} required />
                <select value={newUser.roleId} onChange={(e) => setNewUser({ ...newUser, roleId: e.target.value })}>
                  <option value="">Selecione um perfil...</option>
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <button className="btn" type="submit">Criar Usuário</button>
              </form>
              <table>
                <thead><tr><th>ID</th><th>Nome</th><th>E-mail</th><th>Super Admin</th></tr></thead>
                <tbody>{users.map((u) => <tr key={u.id}><td>#{u.id}</td><td>{u.name}</td><td>{u.email}</td><td>{u.is_super_admin ? 'Sim' : 'Não'}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Perfis e Permissões Liberadas</h3>
              <form onSubmit={async (e) => {
                e.preventDefault();
                if (!newRoleName.trim()) return;
                await api('/roles', { method: 'POST', body: JSON.stringify({ name: newRoleName, permissions: [] }) });
                setNewRoleName('');
                setRoles(await api('/roles'));
              }} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                <input placeholder="Nome do novo perfil" value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} />
                <button className="btn" type="submit">Criar Perfil</button>
              </form>
              {roles.map((r) => (
                <div key={r.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 10 }}>
                  <strong>{r.name}</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 6, marginTop: 8 }}>
                    {allPerms.map((p) => (
                      <label key={p.code} style={{ fontSize: '0.82rem', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input type="checkbox" checked={r.permissions?.includes(p.code)} onChange={async () => {
                          const has = r.permissions.includes(p.code);
                          const next = has ? r.permissions.filter((x: string) => x !== p.code) : [...r.permissions, p.code];
                          await api(`/roles/${r.id}/permissions`, { method: 'PUT', body: JSON.stringify({ permissions: next }) });
                          setRoles(await api('/roles'));
                        }} />
                        <span>{p.code}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === '/admin/auditoria' && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Auditoria de Processos e Transações</h3>
            <table>
              <thead><tr><th>Data/Hora</th><th>Módulo</th><th>Ação</th><th>Entidade</th><th>Detalhes</th></tr></thead>
              <tbody>{auditLogs.map((l) => <tr key={l.id}><td>{l.created_at}</td><td>{l.module_id}</td><td><strong>{l.action}</strong></td><td>{l.entity} #{l.entity_id}</td><td style={{ fontSize: '0.78rem', color: '#475569' }}>{l.details_json}</td></tr>)}</tbody>
            </table>
          </div>
        )}

        {tab === '/fiscal/cobertura' && coverage && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Matriz de Cobertura Fiscal ({coverage.totalUfs} UFs) — Ambiente: {coverage.ambienteAtual}</h3>
            <table>
              <thead><tr><th>UF</th><th>Autorizador NF-e</th><th>Autorizador NFC-e</th><th>Homologação</th><th>Empresa Configurada</th></tr></thead>
              <tbody>
                {coverage.ufs.map((u: any) => (
                  <tr key={u.uf}>
                    <td><strong>{u.uf}</strong> - {u.nome}</td><td>{u.nfeAuthorizer}</td><td>{u.nfceAuthorizer}</td>
                    <td><span className={`badge ${u.testedHomologacao ? 'badge-ok' : 'badge-warn'}`}>{u.testedHomologacao ? 'Testado' : 'Pendente'}</span></td>
                    <td><span className={`badge ${u.empresaConfiguradaNfe ? 'badge-ok' : 'badge-err'}`}>{u.empresaConfiguradaNfe ? 'Habilitada' : u.pendenciasNfe[0]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
