import type {Transaction} from './types';
import {formatDate, formatTime} from './dates';
import {formatPDFMoney} from './format';
import {calculateTotals} from './stats';

export interface PdfOptions {
  transactions: Transaction[];
  periodLabel: string;
  filters: string[];
  logoUrl?: string;
}

export async function downloadPDF({transactions, periodLabel, filters, logoUrl = './logo.png'}: PdfOptions): Promise<void> {
  const [{jsPDF}, {default: autoTable}] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF();
  const {totalIncome, totalExpense, balance} = calculateTotals(transactions);

  try {
    const res = await fetch(logoUrl);
    const blob = await res.blob();
    const base64 = await new Promise<string>(resolve => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
    doc.addImage(base64, 'PNG', 14, 14, 15, 15);
    doc.setTextColor(30, 30, 36);
    doc.setFontSize(26);
    doc.setFont('helvetica', 'bold');
    doc.text('KAASU', 33, 24);
    doc.setTextColor(147, 51, 234);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('by AK', 33, 30);
  } catch {
    doc.setTextColor(30, 30, 36);
    doc.setFontSize(26);
    doc.setFont('helvetica', 'bold');
    doc.text('KAASU', 14, 25);
  }

  doc.setTextColor(80, 80, 80);
  doc.setFontSize(11);
  doc.text('Expense Report', 14, 45);
  doc.setFontSize(9);
  doc.text(`Generated on: ${formatDate(new Date())}`, 14, 51);
  doc.text(`Period: ${periodLabel}`, 14, 56);
  if (filters.length) doc.text(doc.splitTextToSize(`Filters: ${filters.join(' | ')}`, 80).slice(0, 2), 14, 60);

  doc.setFillColor(245, 246, 250);
  doc.roundedRect(100, 15, 95, 45, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text('Total Income:', 105, 28);
  doc.setTextColor(16, 185, 129);
  doc.text(formatPDFMoney(totalIncome), 190, 28, {align: 'right'});
  doc.setTextColor(100, 100, 100);
  doc.text('Total Expense:', 105, 38);
  doc.setTextColor(239, 68, 68);
  doc.text(formatPDFMoney(totalExpense), 190, 38, {align: 'right'});
  doc.setTextColor(100, 100, 100);
  doc.text('Balance:', 105, 48);
  doc.setTextColor(30, 30, 36);
  doc.setFont('helvetica', 'bold');
  doc.text((balance < 0 ? '-' : '') + formatPDFMoney(balance), 190, 48, {align: 'right'});

  const expOnly = transactions.filter(t => t.type === 'expense');
  const biggest = expOnly.length ? expOnly.reduce((m, c) => (m.amount > c.amount ? m : c)) : null;
  doc.setFillColor(245, 246, 250);
  doc.roundedRect(14, 65, 181, 20, 2, 2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 80, 80);
  doc.text('Analytics Insight:', 18, 73);
  doc.setTextColor(30, 30, 36);
  doc.setFont('helvetica', 'bold');
  doc.text(
    biggest
      ? `Highest single expense: ${biggest.desc} (${formatPDFMoney(biggest.amount)}) in ${biggest.category}`
      : 'No expenses recorded for this period.',
    18,
    80,
  );

  autoTable(doc, {
    head: [['Date', 'Description', 'Category', 'Type', 'Amount']],
    body: transactions.map(t => [
      t.time ? `${formatDate(t.date)} ${formatTime(t.time)}` : formatDate(t.date),
      t.desc,
      t.category,
      t.type === 'income' ? 'INCOME' : t.type === 'transfer' ? 'TRANSFER' : 'EXPENSE',
      (t.type === 'income' ? '+' : t.type === 'transfer' ? '' : '-') + formatPDFMoney(t.amount),
    ]),
    startY: 95,
    theme: 'striped',
    headStyles: {fillColor: [24, 24, 27], textColor: 255, fontStyle: 'bold'},
    styles: {font: 'helvetica', fontSize: 9, cellPadding: 4},
    alternateRowStyles: {fillColor: [250, 250, 252]},
    didParseCell: data => {
      if (data.column.index === 4 && data.cell.section === 'body') {
        const kind = (data.row.raw as string[])[3];
        if (kind === 'INCOME') data.cell.styles.textColor = [16, 185, 129];
        else if (kind === 'EXPENSE') data.cell.styles.textColor = [239, 68, 68];
      }
    },
  });

  doc.save('Kaasu-Transactions.pdf');
}
