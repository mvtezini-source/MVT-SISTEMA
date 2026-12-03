import forge from 'node-forge';
import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import { Response } from 'express';

export function signXmlWithA1(xml: string, pfxBase64: string, certPassword: string): string {
  const pfxDer = forge.util.decode64(pfxBase64);
  const pfxAsn1 = forge.asn1.fromDer(pfxDer);
  const p12 = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, certPassword);

  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });

  const keyObj = keyBags[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]?.key;
  const certObj = certBags[forge.pki.oids.certBag]?.[0]?.cert;
  if (!keyObj || !certObj) {
    throw new Error('Certificado A1 inválido: chave privada ou certificado X.509 não encontrados.');
  }

  const privateKeyPem = forge.pki.privateKeyToPem(keyObj);
  const certPem = forge.pki.certificateToPem(certObj);
  const certBase64 = certPem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\r?\n/g, '');

  const digest = crypto.createHash('sha256').update(xml, 'utf8').digest('base64');
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(xml, 'utf8');
  const signatureValue = signer.sign(privateKeyPem, 'base64');

  const signatureBlock = `<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><DigestValue>${digest}</DigestValue></SignedInfo><SignatureValue>${signatureValue}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certBase64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  return xml.replace(/<\/(NFe|infNFe|DPS|GerarNfseEnvio)>/, `${signatureBlock}</$1>`);
}

export function streamFiscalPdf(doc: any, company: any, res: Response): void {
  const pdf = new PDFDocument({ margin: 40, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="doc-${doc.modelo}-${doc.id}.pdf"`);
  pdf.pipe(res);

  const titulo =
    doc.modelo === '55'
      ? 'DANFE — Documento Auxiliar da NF-e (Modelo 55)'
      : doc.modelo === '65'
      ? 'DANFE NFC-e — Documento Auxiliar de Nota Fiscal de Consumidor (Modelo 65)'
      : 'NFS-e — Nota Fiscal de Serviços Eletrônica';

  pdf.fontSize(14).font('Helvetica-Bold').text(titulo, { align: 'center' });
  pdf.moveDown(0.5);

  if (doc.ambiente === 'HOMOLOGACAO') {
    pdf.fontSize(11).fillColor('red').text('SEM VALOR FISCAL — EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO', { align: 'center' });
    pdf.fillColor('black');
    pdf.moveDown(0.5);
  }

  pdf.fontSize(10).font('Helvetica');
  pdf.text(`Emitente: ${company?.razao_social || 'Empresa'} (CNPJ: ${company?.cnpj || '—'})`);
  pdf.text(`Documento #${doc.id} | Número: ${doc.numero_nota || doc.id} | Série: ${doc.serie || '1'}`);
  pdf.text(`Status: ${doc.status} | Protocolo: ${doc.protocolo || '—'}`);
  if (doc.chave_acesso) pdf.text(`Chave de Acesso: ${doc.chave_acesso}`);
  pdf.text(`Valor Total: R$ ${Number(doc.total_amount || 0).toFixed(2)}`);
  if (doc.qr_code_url) {
    pdf.moveDown(0.5);
    pdf.text(`QR Code / Consulta: ${doc.qr_code_url}`);
  }
  pdf.moveDown(1);
  pdf.fontSize(8).fillColor('gray').text(`Gerado em ${new Date().toLocaleString('pt-BR')} pelo MVT-SISTEMA ERP`);
  pdf.end();
}
