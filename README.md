# MVT-SISTEMA — ERP Web Modular Brasileiro

Monólito modular em TypeScript, Node.js, Express, SQLite (`node:sqlite`) e React + Vite.

## Instalação e Execução

```bash
# 1. Instalar dependências do backend
npm install

# 2. Instalar dependências e compilar o frontend
cd web
npm install
npm run build
cd ..

# 3. Rodar em desenvolvimento (backend na porta 3001)
npm run dev

# 4. Rodar testes automatizados de aceite
npm test
```

Credenciais iniciais de demonstração:
- **E-mail:** `admin@mvt.com.br`
- **Senha:** `admin123`

## Mapa de Dependências dos Módulos

- `01-admin` (núcleo): sem dependências.
- `02-clientes-fornecedores`: `admin`
- `03-produtos-servicos`: `admin`
- `05-estoque`: `admin`, `produtos-servicos`
- `07-financeiro`: `admin`
- `08-caixa-bancos`: `admin`
- `06-vendas-pdv`: `admin`, `clientes-fornecedores`, `produtos-servicos`, `financeiro` (integra opcionalmente com `estoque` e `caixa-bancos`)
- `04-compras`: `admin`, `clientes-fornecedores`, `produtos-servicos`, `estoque`, `financeiro`
- `09-tributacao`: `admin`
- `10-fiscal-compartilhado`: `admin`, `tributacao`
- `11-nfe`, `12-nfce`, `13-nfse`: `admin`, `fiscal-compartilhado`, `tributacao`
- `14-importacao`: `admin`
- `15-relatorios`: `admin`

## Backup e Restauração

```powershell
# Backup consistente (SQLite)
node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync('./data/erp.sqlite'); db.exec(\"VACUUM INTO './data/backup-erp.sqlite'\");"

# Restauração
Copy-Item ./data/backup-erp.sqlite ./data/erp.sqlite -Force
```

## Como Estender

1. **Novo Módulo**: Crie `src/modules/<id>/index.ts` implementando `ErpModule` (migrações, permissões, entradas de menu, operações internas no `InternalBus` e `createRouter`) e registre em `src/core/app.ts`.
2. **Nova Regra Tributária**: Adicione via `POST /api/tributacao/regras` ou em `src/modules/09-tributacao/index.ts`.
3. **Novo Conector NFS-e**: Adicione o município/provedor em `src/modules/10-fiscal-compartilhado/coverage-data.ts` e trate a rota em `src/modules/13-nfse/index.ts`.
4. **Novo Formato de Importação**: Adicione o parser em `src/modules/14-importacao/index.ts`.
