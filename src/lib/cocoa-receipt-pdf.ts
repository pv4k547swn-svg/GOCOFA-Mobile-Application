import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import type {
  CocoaMobileMoneyProvider,
  CocoaPaymentMethod,
} from './cocoa-purchasing-api';

export type CocoaReceiptPdfData = {
  receiptNumber: string;
  transactionId: string;
  farmerName: string;
  farmCode: string | null;
  quantityKg: number;
  costPerKg: number;
  totalCost: number;
  paymentMethod: CocoaPaymentMethod | null;
  paymentProvider: CocoaMobileMoneyProvider | null;
  latitude: number | null;
  longitude: number | null;
  verifiedAt: string;
  createdAt: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatAmount(amount: number) {
  return `Le ${amount.toLocaleString('en-SL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPaymentMethod(
  method: CocoaPaymentMethod | null,
  provider: CocoaMobileMoneyProvider | null,
) {
  if (method === 'mobile_money') {
    if (provider === 'africell') return 'Mobile Money - Africell';
    if (provider === 'orange') return 'Mobile Money - Orange';
    return 'Mobile Money';
  }
  if (method === 'cash') return 'Cash';
  if (method === 'bank') return 'Bank';
  return 'Not recorded';
}

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString();
}

function buildReceiptHtml(receipt: CocoaReceiptPdfData) {
  const rows = [
    ['Receipt number', receipt.receiptNumber],
    ['Transaction ID', receipt.transactionId],
    ['Farmer', receipt.farmerName],
    ['Farm', receipt.farmCode ?? 'Not linked'],
    ['Quantity', `${receipt.quantityKg.toLocaleString()} kg`],
    ['Cost per kg', formatAmount(receipt.costPerKg)],
    ['Total paid', formatAmount(receipt.totalCost)],
    ['Payment method', formatPaymentMethod(receipt.paymentMethod, receipt.paymentProvider)],
    [
      'GPS location',
      receipt.latitude !== null && receipt.longitude !== null
        ? `${receipt.latitude.toFixed(6)}, ${receipt.longitude.toFixed(6)}`
        : 'Not captured',
    ],
    ['Verified', formatTimestamp(receipt.verifiedAt)],
    ['Receipt created', formatTimestamp(receipt.createdAt)],
  ];

  return `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>GOCOFA Receipt ${escapeHtml(receipt.receiptNumber)}</title>
        <style>
          @page { size: A4; margin: 22mm 18mm; }
          body { color: #17243A; font: 14px Arial, sans-serif; }
          header { border-bottom: 3px solid #087443; margin-bottom: 24px; padding-bottom: 16px; }
          h1 { color: #087443; font-size: 24px; margin: 0 0 6px; }
          h2 { font-size: 18px; margin: 0; }
          .status { color: #087443; font-weight: 700; margin-top: 10px; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border-bottom: 1px solid #D9E1ED; padding: 11px 8px; text-align: left; }
          th { color: #68758A; font-size: 12px; width: 38%; }
          .total td { color: #087443; font-size: 16px; font-weight: 700; }
          footer { border-top: 1px solid #D9E1ED; color: #68758A; font-size: 11px; margin-top: 30px; padding-top: 12px; }
        </style>
      </head>
      <body>
        <header>
          <h1>GOCOFA</h1>
          <h2>Cocoa Purchase Receipt</h2>
          <div class="status">VERIFIED</div>
        </header>
        <table>
          <tbody>
            ${rows.map(([label, value]) => `
              <tr class="${label === 'Total paid' ? 'total' : ''}">
                <th>${escapeHtml(label)}</th>
                <td>${escapeHtml(value)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <footer>This receipt records a verified cocoa purchase in the GOCOFA system.</footer>
      </body>
    </html>`;
}

export async function generateCocoaReceiptPdf(receipt: CocoaReceiptPdfData) {
  const { uri } = await Print.printToFileAsync({ html: buildReceiptHtml(receipt) });
  if (Platform.OS === 'web') return;

  if (Platform.OS === 'android') {
    await Print.printAsync({ uri });
    return;
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      dialogTitle: `Receipt ${receipt.receiptNumber}`,
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
    });
    return;
  }

  await Print.printAsync({ uri });
}
