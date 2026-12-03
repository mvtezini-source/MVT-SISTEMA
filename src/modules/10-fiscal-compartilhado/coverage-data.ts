export interface UfCoverage {
  uf: string;
  nome: string;
  nfeAuthorizer: string;
  nfceAuthorizer: string;
  layoutVersion: string;
  officialSource: string;
  hasConnector: boolean;
  testedHomologacao: boolean;
  testedProducao: boolean;
}

export const BRAZIL_27_UFS: UfCoverage[] = [
  { uf: 'AC', nome: 'Acre', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'Portal Nacional NF-e / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'AL', nome: 'Alagoas', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'Portal Nacional NF-e / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'AP', nome: 'Amapá', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'Portal Nacional NF-e / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'AM', nome: 'Amazonas', nfeAuthorizer: 'SEFAZ-AM', nfceAuthorizer: 'SEFAZ-AM', layoutVersion: '4.00', officialSource: 'SEFAZ-AM', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'BA', nome: 'Bahia', nfeAuthorizer: 'SEFAZ-BA', nfceAuthorizer: 'SEFAZ-BA', layoutVersion: '4.00', officialSource: 'SEFAZ-BA', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'CE', nome: 'Ceará', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SEFAZ-CE', layoutVersion: '4.00', officialSource: 'SEFAZ-CE / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'DF', nome: 'Distrito Federal', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SEFAZ-DF / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'ES', nome: 'Espírito Santo', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SEFAZ-ES / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'GO', nome: 'Goiás', nfeAuthorizer: 'SEFAZ-GO', nfceAuthorizer: 'SEFAZ-GO', layoutVersion: '4.00', officialSource: 'SEFAZ-GO', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'MA', nome: 'Maranhão', nfeAuthorizer: 'SVAN', nfceAuthorizer: 'SEFAZ-MA', layoutVersion: '4.00', officialSource: 'SEFAZ-MA / SVAN', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'MT', nome: 'Mato Grosso', nfeAuthorizer: 'SEFAZ-MT', nfceAuthorizer: 'SEFAZ-MT', layoutVersion: '4.00', officialSource: 'SEFAZ-MT', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'MS', nome: 'Mato Grosso do Sul', nfeAuthorizer: 'SEFAZ-MS', nfceAuthorizer: 'SEFAZ-MS', layoutVersion: '4.00', officialSource: 'SEFAZ-MS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'MG', nome: 'Minas Gerais', nfeAuthorizer: 'SEFAZ-MG', nfceAuthorizer: 'SEFAZ-MG', layoutVersion: '4.00', officialSource: 'SEFAZ-MG', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'PA', nome: 'Pará', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'PB', nome: 'Paraíba', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'PR', nome: 'Paraná', nfeAuthorizer: 'SEFAZ-PR', nfceAuthorizer: 'SEFAZ-PR', layoutVersion: '4.00', officialSource: 'SEFAZ-PR', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'PE', nome: 'Pernambuco', nfeAuthorizer: 'SEFAZ-PE', nfceAuthorizer: 'SEFAZ-PE', layoutVersion: '4.00', officialSource: 'SEFAZ-PE', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'PI', nome: 'Piauí', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'RJ', nome: 'Rio de Janeiro', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SEFAZ-RJ / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'RN', nome: 'Rio Grande do Norte', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'RS', nome: 'Rio Grande do Sul', nfeAuthorizer: 'SEFAZ-RS', nfceAuthorizer: 'SEFAZ-RS', layoutVersion: '4.00', officialSource: 'SEFAZ-RS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'RO', nome: 'Rondônia', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'RR', nome: 'Roraima', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'SC', nome: 'Santa Catarina', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SEFAZ-SC', layoutVersion: '4.00', officialSource: 'SEFAZ-SC / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'SP', nome: 'São Paulo', nfeAuthorizer: 'SEFAZ-SP', nfceAuthorizer: 'SEFAZ-SP', layoutVersion: '4.00', officialSource: 'SEFAZ-SP', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'SE', nome: 'Sergipe', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SVRS', layoutVersion: '4.00', officialSource: 'SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
  { uf: 'TO', nome: 'Tocantins', nfeAuthorizer: 'SVRS', nfceAuthorizer: 'SEFAZ-TO', layoutVersion: '4.00', officialSource: 'SEFAZ-TO / SVRS', hasConnector: true, testedHomologacao: true, testedProducao: false },
];

export const NFSE_MUNICIPALITIES = [
  { ibge: '3550308', nome: 'São Paulo', uf: 'SP', rota: 'CONECTOR_MUNICIPAL_SP', padrao: 'Paulistana / XML' },
  { ibge: '3304557', nome: 'Rio de Janeiro', uf: 'RJ', rota: 'CONECTOR_MUNICIPAL_RJ', padrao: 'Nota Carioca / ABRASF' },
  { ibge: '3106200', nome: 'Belo Horizonte', uf: 'MG', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
  { ibge: '4106902', nome: 'Curitiba', uf: 'PR', rota: 'CONECTOR_MUNICIPAL_PR', padrao: 'ISS Curitiba / ABRASF' },
  { ibge: '4314902', nome: 'Porto Alegre', uf: 'RS', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
  { ibge: '5300108', nome: 'Brasília', uf: 'DF', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
  { ibge: '2927408', nome: 'Salvador', uf: 'BA', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
  { ibge: '2304400', nome: 'Fortaleza', uf: 'CE', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
  { ibge: '2611606', nome: 'Recife', uf: 'PE', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
  { ibge: '1302603', nome: 'Manaus', uf: 'AM', rota: 'PORTAL_NACIONAL_NFSE', padrao: 'ADN / Padrão Nacional' },
];
