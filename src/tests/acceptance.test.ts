import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createErpApp, ErpApp } from '../core/app';

describe('Testes Obrigatórios de Aceite - MVT-SISTEMA ERP', () => {
  let erp: ErpApp;
  let adminToken: string;

  beforeEach(async () => {
    erp = createErpApp(':memory:');
    const res = await request(erp.app)
      .post('/api/auth/login')
      .send({ email: 'admin@mvt.com.br', password: 'admin123' });
    expect(res.status).toBe(200);
    adminToken = res.body.token;
  });

  it('Cenário 1: Venda de R$ 300,00 com R$ 100,00 no Pix e duas parcelas de R$ 100,00', async () => {
    // 1. Cadastrar cliente e produto + entrada inicial de estoque
    const cli = await request(erp.app)
      .post('/api/clientes-fornecedores')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tipo_pessoa: 'PF', nome_razao: 'João Silva', cpf_cnpj: '11122233344' });
    expect(cli.status).toBe(201);

    const prod = await request(erp.app)
      .post('/api/produtos-servicos')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tipo: 'PRODUTO', sku: 'SKU-001', nome: 'Mercadoria Teste', preco: 150 });
    expect(prod.status).toBe(201);

    await request(erp.app)
      .post('/api/estoque/ajustes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ itemId: prod.body.id, type: 'ENTRADA', quantity: 10, reason: 'Saldo inicial' });

    // 2. Registrar venda de 2x R$ 150 = R$ 300,00 (R$ 100 Pix + 2x R$ 100 Prazo)
    const venda = await request(erp.app)
      .post('/api/vendas-pdv')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        partnerId: cli.body.id,
        items: [{ itemId: prod.body.id, quantity: 2, unitPrice: 150 }],
        payments: [
          { method: 'PIX', amount: 100 },
          { method: 'PRAZO', amount: 200, installments: 2 },
        ],
      });
    expect(venda.status).toBe(201);
    expect(venda.body.totalAmount).toBe(300);
    expect(venda.body.paidAmount).toBe(100);
    expect(venda.body.receivableAmount).toBe(200);
    expect(venda.body.generatedTitles).toHaveLength(2);

    // 3. Conferir Caixa (R$ 100,00), Financeiro (R$ 200,00 a receber) e Estoque (1 saída de 2 un -> saldo 8)
    const caixa = await request(erp.app)
      .get('/api/caixa-bancos/saldo')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(caixa.body.saldoLiquido).toBe(100);

    const titulos = await request(erp.app)
      .get('/api/financeiro/titulos?type=RECEBER')
      .set('Authorization', `Bearer ${adminToken}`);
    const totalAberto = titulos.body.reduce((acc: number, t: any) => acc + t.open_balance, 0);
    expect(totalAberto).toBe(200);

    const saldos = await request(erp.app)
      .get('/api/estoque/saldos')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(saldos.body[0].quantity).toBe(8);

    // 4. Emitir NF-e e confirmar que valores comerciais permanecem preservados
    const nfe = await request(erp.app)
      .post('/api/nfe/emitir')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ saleId: venda.body.saleId, totalAmount: 300 });
    expect(nfe.status).toBe(201);
    expect(nfe.body.status).toBe('AUTORIZADA');
    expect(nfe.body.total_amount).toBe(300);
  });

  it('Cenário 2: Importar título de R$ 1.000,00 com baixa anterior de R$ 400,00 e reimportar sem duplicar', async () => {
    const payload = {
      entityType: 'FINANCEIRO',
      fileName: 'titulos.csv',
      mode: 'HISTORICO',
      rows: [
        {
          external_code: 'TIT-1000',
          type: 'RECEBER',
          description: 'Fatura migrada',
          original_amount: '1.000,00',
          paid_amount: '400,00',
          due_date: '30/12/2026',
          settlement_date: '01/12/2026',
        },
      ],
    };

    const imp1 = await request(erp.app)
      .post('/api/importacao/executar')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    expect(imp1.status).toBe(201);
    expect(imp1.body.createdCount).toBe(1);

    // Reimportar o mesmo arquivo
    const imp2 = await request(erp.app)
      .post('/api/importacao/executar')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    expect(imp2.status).toBe(201);
    expect(imp2.body.ignoredCount).toBe(1);

    const titulos = await request(erp.app)
      .get('/api/financeiro/titulos?type=RECEBER')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(titulos.body).toHaveLength(1);
    expect(titulos.body[0].original_amount).toBe(1000);
    expect(titulos.body[0].paid_amount).toBe(400);
    expect(titulos.body[0].open_balance).toBe(600);
  });

  it('Cenário 3: Empresa de serviços com Estoque, NF-e e NFC-e desativados', async () => {
    // Desativar Compras (depende de Estoque), Estoque, NF-e e NFC-e
    await request(erp.app).post('/api/modules/compras/deactivate').set('Authorization', `Bearer ${adminToken}`).send({});
    await request(erp.app).post('/api/modules/estoque/deactivate').set('Authorization', `Bearer ${adminToken}`).send({});
    await request(erp.app).post('/api/modules/nfe/deactivate').set('Authorization', `Bearer ${adminToken}`).send({});
    await request(erp.app).post('/api/modules/nfce/deactivate').set('Authorization', `Bearer ${adminToken}`).send({});

    // Cadastrar serviço e vender
    const srv = await request(erp.app)
      .post('/api/produtos-servicos')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tipo: 'SERVICO', sku: 'SRV-01', nome: 'Consultoria TI', preco: 500, codigo_lc116: '01.07' });
    expect(srv.status).toBe(201);

    const venda = await request(erp.app)
      .post('/api/vendas-pdv')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ itemId: srv.body.id, quantity: 1, unitPrice: 500 }],
        payments: [{ method: 'PRAZO', amount: 500, installments: 1 }],
      });
    expect(venda.status).toBe(201);

    const nfse = await request(erp.app)
      .post('/api/nfse/emitir')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ saleId: venda.body.saleId, totalAmount: 500 });
    expect(nfse.status).toBe(201);
    expect(nfse.body.status).toBe('AUTORIZADA');
  });

  it('Cenário 4: Desativar NFC-e em filial com transmissão pendente identifica pendência e preserva consulta', async () => {
    // Emitir NFC-e em contingência (pendente de transmissão)
    const nfce = await request(erp.app)
      .post('/api/nfce/emitir')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ totalAmount: 50, contingencia: true });
    expect(nfce.status).toBe(201);
    expect(nfce.body.status).toBe('CONTINGENCIA');

    const deact = await request(erp.app)
      .post('/api/modules/nfce/deactivate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ branchId: 1 });
    expect(deact.status).toBe(409);
    expect(deact.body.pendencies[0].code).toBe('NFCE_TRANSMISSAO_PENDENTE');
  });

  it('Cenário 5: Conexão cai após autorizador receber NF-e -> consulta recupera protocolo sem duplicar', async () => {
    const nfeTimeout = await request(erp.app)
      .post('/api/nfe/emitir')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ saleId: 99, totalAmount: 250, simulateTimeout: true });
    expect(nfeTimeout.status).toBe(202);
    expect(nfeTimeout.body.status).toBe('TIMEOUT_CONSULTA');

    const consulta = await request(erp.app)
      .post(`/api/nfe/${nfeTimeout.body.id}/consultar`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(consulta.status).toBe(200);
    expect(consulta.body.status).toBe('AUTORIZADA');
    expect(consulta.body.protocolo).toBeTruthy();

    // Tentar reemitir para a mesma venda retorna o mesmo documento (idempotência)
    const reemissao = await request(erp.app)
      .post('/api/nfe/emitir')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ saleId: 99, totalAmount: 250 });
    expect(reemissao.body.id).toBe(nfeTimeout.body.id);
  });

  it('Cenário 6: Usuário sem permissão ou acesso à filial é bloqueado pelo servidor', async () => {
    // Criar usuário sem permissão financeira
    const u = await request(erp.app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Operador', email: 'op@mvt.com.br', password: '123', branchIds: [1] });
    expect(u.status).toBe(201);

    const login = await request(erp.app)
      .post('/api/auth/login')
      .send({ email: 'op@mvt.com.br', password: '123' });
    const opToken = login.body.token;

    const blockedPerm = await request(erp.app)
      .get('/api/financeiro/titulos')
      .set('Authorization', `Bearer ${opToken}`);
    expect(blockedPerm.status).toBe(403);

    const blockedBranch = await request(erp.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${opToken}`)
      .set('x-branch-id', '999');
    expect(blockedBranch.status).toBe(403);
  });

  it('Cenário 7: Administrador consulta a cobertura fiscal (27 UFs + municípios + pendências)', async () => {
    const res = await request(erp.app)
      .get('/api/fiscal-compartilhado/cobertura?uf=SP')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.totalUfs).toBe(27);
    expect(res.body.ufs).toHaveLength(27);
    expect(res.body.municipios.length).toBeGreaterThan(0);
    expect(res.body.ufs[0].pendenciasNfe).toContain('Certificado digital A1 não configurado');
  });
});
