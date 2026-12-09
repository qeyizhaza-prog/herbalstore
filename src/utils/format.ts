import type { OrderRecord } from '../types/herbal.ts';

export const STORE_WHATSAPP_NUMBER = '628990615120';
export const STORE_WHATSAPP_DISPLAY = '0899-0615-120';

export function formatRupiah(amount: number): string {
  return 'Rp ' + amount.toLocaleString('id-ID');
}

export function escapeHtml(str: string | undefined | null): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildOrderWhatsAppUrl(order: OrderRecord): string {
  const paymentLabel =
    order.paymentMethod === 'qris'
      ? 'QRIS Instan'
      : order.paymentMethod === 'va_mandiri'
      ? 'Virtual Account Mandiri'
      : 'Virtual Account BCA';

  const itemLines = order.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.productName} (${item.variantLabel}) x${item.quantity} = ${formatRupiah(
          item.lineTotal
        )}`
    )
    .join('\n');

  const lines = [
    `Halo Admin HerbalStore, saya baru saja menyelesaikan checkout pesanan:`,
    '',
    `No. Pesanan: ${order.orderNumber}`,
    `Tanggal: ${order.createdAtLabel}`,
    '',
    `Daftar Produk:`,
    itemLines,
    '',
    `Subtotal: ${formatRupiah(order.subtotal)}`,
    order.discount > 0 ? `Diskon Promo: -${formatRupiah(order.discount)}` : null,
    `Ongkos Kirim (${order.courierName}): ${
      order.shippingCost === 0 ? 'Gratis' : formatRupiah(order.shippingCost)
    }`,
    `Total Pembayaran: ${formatRupiah(order.total)}`,
    `Metode Pembayaran: ${paymentLabel}`,
    '',
    `Data Penerima:`,
    `Nama: ${order.customerName}`,
    `No. HP: ${order.phone}`,
    `Alamat: ${order.address}, ${order.city} ${order.postalCode}`,
    order.deliveryInstruction ? `Catatan: ${order.deliveryInstruction}` : null,
    '',
    `Mohon dibantu follow up untuk proses selanjutnya. Terima kasih!`,
  ].filter((line): line is string => line !== null);

  return `https://wa.me/${STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export function downloadOrderInvoice(order: OrderRecord): void {
  const width = 920;
  const padding = 48;
  const contentWidth = width - padding * 2;
  const scale = 2; // Retina crisp output

  // Pre-calculate dynamic height based on item count & wrapped address
  const tempCanvas = document.createElement('canvas');
  const tempCtx = tempCanvas.getContext('2d');
  if (!tempCtx) return;

  tempCtx.font = '14px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const addressLines = wrapCanvasText(
    tempCtx,
    `${order.address}, ${order.city} ${order.postalCode}`,
    contentWidth * 0.46
  );

  const headerHeight = 132;
  const infoBoxHeight = Math.max(116, 68 + addressLines.length * 20);
  const tableHeaderHeight = 42;
  const itemRowHeight = 62;
  const tableHeight = tableHeaderHeight + order.items.length * itemRowHeight;
  const totalsHeight = order.discount > 0 ? 156 : 128;
  const footerHeight = 96;
  const height = headerHeight + 28 + infoBoxHeight + 28 + tableHeight + 28 + totalsHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top Emerald Banner
  ctx.fillStyle = '#134E4A';
  ctx.fillRect(0, 0, width, headerHeight);

  // Accent strip
  ctx.fillStyle = '#059669';
  ctx.fillRect(0, headerHeight - 6, width, 6);

  // Brand Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 28px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('HerbalStore', padding, 54);

  ctx.fillStyle = '#A7F3D0';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText('Katalog Herbal Alami Terdaftar BPOM • Bukti Transaksi Resmi', padding, 78);
  ctx.fillText(`WhatsApp CS Resmi: ${STORE_WHATSAPP_DISPLAY}`, padding, 100);

  // Right Invoice Meta
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(`INVOICE ${order.orderNumber}`, width - padding, 52);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  ctx.fillText(`Tanggal: ${order.createdAtLabel}`, width - padding, 78);
  ctx.fillText(`Resi (AWB): ${order.awbNumber}`, width - padding, 100);
  ctx.textAlign = 'left';

  // Info Cards Row
  let y = headerHeight + 28;
  const colGap = 20;
  const colW = (contentWidth - colGap) / 2;

  const drawRoundedRect = (x: number, ry: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, ry);
    ctx.lineTo(x + w - r, ry);
    ctx.quadraticCurveTo(x + w, ry, x + w, ry + r);
    ctx.lineTo(x + w, ry + h - r);
    ctx.quadraticCurveTo(x + w, ry + h, x + w - r, ry + h);
    ctx.lineTo(x + r, ry + h);
    ctx.quadraticCurveTo(x, ry + h, x, ry + h - r);
    ctx.lineTo(x, ry + r);
    ctx.quadraticCurveTo(x, ry, x + r, ry);
    ctx.closePath();
  };

  // Left box: Recipient
  drawRoundedRect(padding, y, colW, infoBoxHeight, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#065F46';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('PENERIMA & ALAMAT TUJUAN', padding + 18, y + 26);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${order.customerName} (${order.phone})`, padding + 18, y + 50);

  ctx.fillStyle = '#475569';
  ctx.font = '400 13px "Plus Jakarta Sans", system-ui, sans-serif';
  addressLines.forEach((line, idx) => {
    ctx.fillText(line, padding + 18, y + 72 + idx * 20);
  });

  // Right box: Shipping & Payment
  const rightX = padding + colW + colGap;
  drawRoundedRect(rightX, y, colW, infoBoxHeight, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.fillStyle = '#065F46';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('PENGIRIMAN & PEMBAYARAN', rightX + 18, y + 26);

  ctx.fillStyle = '#334155';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Ekspedisi: ${order.courierName}`, rightX + 18, y + 50);
  ctx.fillText(`Status Pesanan: ${order.status}`, rightX + 18, y + 72);
  ctx.fillStyle = order.paymentStatus === 'Dibayar' ? '#047857' : '#B45309';
  ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Pembayaran: ${order.paymentStatus}`, rightX + 18, y + 94);

  // Items Table
  y += infoBoxHeight + 28;
  drawRoundedRect(padding, y, contentWidth, tableHeaderHeight, 10);
  ctx.fillStyle = '#ECFDF5';
  ctx.fill();

  ctx.fillStyle = '#065F46';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('NO', padding + 16, y + 26);
  ctx.fillText('PRODUK HERBAL', padding + 58, y + 26);
  ctx.textAlign = 'center';
  ctx.fillText('QTY', padding + contentWidth - 250, y + 26);
  ctx.textAlign = 'right';
  ctx.fillText('HARGA', padding + contentWidth - 130, y + 26);
  ctx.fillText('SUBTOTAL', padding + contentWidth - 16, y + 26);
  ctx.textAlign = 'left';

  y += tableHeaderHeight;

  order.items.forEach((item, idx) => {
    const rowY = y + idx * itemRowHeight;

    // Row divider
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(padding, rowY + itemRowHeight);
    ctx.lineTo(padding + contentWidth, rowY + itemRowHeight);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(String(idx + 1), padding + 18, rowY + 28);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
    const maxNameWidth = contentWidth - 340;
    let displayName = item.productName;
    while (ctx.measureText(displayName).width > maxNameWidth && displayName.length > 8) {
      displayName = displayName.slice(0, -2) + '…';
    }
    ctx.fillText(displayName, padding + 58, rowY + 26);

    ctx.fillStyle = '#64748B';
    ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${item.variantLabel} • ${item.registrationNumber}`, padding + 58, rowY + 46);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F172A';
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${item.quantity}x`, padding + contentWidth - 250, rowY + 34);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(formatRupiah(item.unitPrice), padding + contentWidth - 130, rowY + 34);

    ctx.fillStyle = '#047857';
    ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(formatRupiah(item.lineTotal), padding + contentWidth - 16, rowY + 34);
    ctx.textAlign = 'left';
  });

  // Totals Box
  y += order.items.length * itemRowHeight + 24;
  const totalsW = 340;
  const totalsX = width - padding - totalsW;
  drawRoundedRect(totalsX, y, totalsW, totalsHeight, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  let ty = y + 30;
  const drawTotalRow = (label: string, value: string, color = '#334155', bold = false) => {
    ctx.fillStyle = color;
    ctx.font = `${bold ? '700' : '500'} 13px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(label, totalsX + 18, ty);
    ctx.textAlign = 'right';
    ctx.fillText(value, totalsX + totalsW - 18, ty);
    ctx.textAlign = 'left';
    ty += 26;
  };

  drawTotalRow('Subtotal Produk', formatRupiah(order.subtotal));
  if (order.discount > 0) {
    drawTotalRow('Diskon Promo', `-${formatRupiah(order.discount)}`, '#059669', true);
  }
  drawTotalRow(
    'Ongkos Kirim',
    order.shippingCost === 0 ? 'Gratis' : formatRupiah(order.shippingCost),
    order.shippingCost === 0 ? '#059669' : '#334155',
    order.shippingCost === 0
  );

  ctx.strokeStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(totalsX + 18, ty - 12);
  ctx.lineTo(totalsX + totalsW - 18, ty - 12);
  ctx.stroke();

  ty += 10;
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TOTAL TAGIHAN', totalsX + 18, ty);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#047857';
  ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(formatRupiah(order.total), totalsX + totalsW - 18, ty);
  ctx.textAlign = 'left';

  // Footer Disclaimer
  const footerY = height - 48;
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(padding, footerY - 18);
  ctx.lineTo(width - padding, footerY - 18);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '400 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `Bukti transaksi resmi HerbalStore Indonesia • Konfirmasi & Bantuan WhatsApp: ${STORE_WHATSAPP_DISPLAY}`,
    padding,
    footerY
  );
  ctx.fillText(
    'Produk herbal adalah pendukung kebugaran alami dan bukan pengganti diagnosis atau obat dokter.',
    padding,
    footerY + 18
  );

  // Trigger PNG Image Download
  const fileName = `Invoice-${order.orderNumber.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
