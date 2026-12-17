import { formatEtb } from './api-keys';
import { RECEIPT_DISCLAIMER } from './receipts';
import type { ReceiptRecord } from './types';

function formatReceiptTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export async function downloadReceiptPdf(receipt: ReceiptRecord): Promise<void> {
  const { jsPDF } = await import('jspdf');
  // 80mm thermal receipt roll width, generous height
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 215],
  });

  const left = 6;
  const right = 74;
  const contentWidth = right - left;
  let y = 10;

  const drawDashedLine = (yPos: number) => {
    doc.setDrawColor(180, 190, 200);
    doc.setLineWidth(0.25);
    for (let x = left; x < right; x += 2.2) {
      doc.line(x, yPos, Math.min(x + 1.1, right), yPos);
    }
  };

  const addRow = (label: string, value: string, boldValue = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, left, y);

    doc.setFont('courier', boldValue ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value, 42) as string[];
    doc.text(wrapped, right, y, { align: 'right' });
    y += Math.max(4.5, wrapped.length * 3.6 + 1.2);
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('BirrGate Payment Gateway', 40, y, { align: 'center' });
  y += 4.5;

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(4, 120, 87);
  doc.text('INTERNAL TELEBIRR PAYMENT RECEIPT', 40, y, { align: 'center' });
  y += 4;

  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(receipt.receiptNumber, 40, y, { align: 'center' });
  y += 4;

  drawDashedLine(y);
  y += 6;

  // Amount Highlight
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(left, y - 3, contentWidth, 16, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(4, 120, 87);
  doc.text('PAID · VERIFIED VIA TELEBIRR SMS', 40, y + 1.5, { align: 'center' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatEtb(receipt.amount)} ETB`, 40, y + 8.5, { align: 'center' });
  y += 17;

  drawDashedLine(y);
  y += 5.5;

  // Transaction Details
  addRow('Receipt No.', receipt.receiptNumber, true);
  addRow('Telebirr Ref', receipt.telebirrRefNumber, true);
  addRow('Merchant', receipt.projectName);
  addRow('Pay-To Name', receipt.merchantTelebirrName);
  addRow('Pay-To Phone', receipt.merchantTelebirrNumber);
  if (receipt.customerName) {
    addRow('Customer', receipt.customerName);
  }
  addRow('Method', 'Telebirr (ETB)');
  addRow('Environment', receipt.environment === 'live' ? 'Live' : 'Test Sandbox');
  addRow('Verified Device', receipt.verifiedByDeviceId);
  addRow('Verified At', formatReceiptTimestamp(receipt.verifiedAt));
  addRow('Issued At', formatReceiptTimestamp(receipt.createdAt));
  if (receipt.description) {
    addRow('Note', receipt.description);
  }

  y += 1;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Transaction Ref (txRef):', left, y);
  y += 3.5;
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  const txLines = doc.splitTextToSize(receipt.txRef, contentWidth) as string[];
  doc.text(txLines, left, y);
  y += txLines.length * 3.3 + 2;

  drawDashedLine(y);
  y += 5;

  // Mandatory Non-Editable Legal Disclaimer Box
  const disclaimerText = RECEIPT_DISCLAIMER;
  const disclaimerLines = doc.splitTextToSize(disclaimerText, contentWidth - 5) as string[];
  const boxHeight = disclaimerLines.length * 3.1 + 8;

  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.3);
  doc.roundedRect(left, y - 1, contentWidth, boxHeight, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(146, 64, 14);
  doc.text('LEGAL DISCLAIMER (NON-EDITABLE)', left + 2.5, y + 3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(120, 53, 15);
  doc.text(disclaimerLines, left + 2.5, y + 6.5);
  y += boxHeight + 5;

  doc.setFont('courier', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('BirrGate Audit Trail · End of Receipt', 40, y, { align: 'center' });

  doc.save(`${receipt.receiptNumber}.pdf`);
}
