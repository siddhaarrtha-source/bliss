import { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { CheckCircle2, Clock, Download, Printer, X } from 'lucide-react';
import {
  formatCurrency,
  isStorewideBogoCode,
  normalizeDistributorDiscountPercent,
  type OrderRecord,
} from '../shared/catalog';

interface InvoiceModalProps {
  order: OrderRecord | null;
  onClose: () => void;
  autoPrint?: boolean;
  onAutoPrintHandled?: () => void;
}

function formatPdfCurrency(amount: number, currency: 'INR' | 'USD'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return `$${safeAmount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `Rs. ${safeAmount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function loadLogoPngDataUrl(
  url: string
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });
    const width = img.naturalWidth || 240;
    const height = img.naturalHeight || 80;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      aspectRatio: width / Math.max(1, height),
    };
  } catch {
    return null;
  }
}

export function InvoiceModal({
  order,
  onClose,
  autoPrint = false,
  onAutoPrintHandled,
}: InvoiceModalProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const canPrintInvoice = Boolean(
    order && order.paymentStatus === 'verified' && order.invoiceNumber
  );

  useEffect(() => {
    if (!autoPrint || !canPrintInvoice) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      window.print();
      onAutoPrintHandled?.();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [autoPrint, canPrintInvoice, onAutoPrintHandled]);

  if (!order) return null;

  if (order.paymentStatus !== 'verified' || !order.invoiceNumber) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white border border-[#E1E5DD] rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[#8A5300]">
              <Clock className="w-5 h-5 shrink-0" />
              <h2 className="font-serif text-lg font-semibold text-[#161D18]">
                Invoice Pending Payment
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notice"
              className="p-1 text-[#556157] hover:text-[#161D18] rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-[#4A554D] leading-relaxed">
            Invoices are generated automatically once payment is completed and verified for Order ID{' '}
            <span className="font-mono font-semibold text-[#161D18]">{order.orderNumber}</span>.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  const issueDate = new Date(order.paymentVerification.verifiedAtIso).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const halfTax = Math.round((order.taxAmount / 2) * 100) / 100;
  const discountPercent = normalizeDistributorDiscountPercent(order.discountPercent);
  const discountAmount = Number.isFinite(order.discountAmount) ? Math.max(0, order.discountAmount || 0) : 0;
  const couponDiscountAmount = Number.isFinite(order.couponDiscountAmount)
    ? Math.max(0, order.couponDiscountAmount || 0)
    : 0;
  const couponLabel = isStorewideBogoCode(order.couponCode)
    ? '1+1 Offer (Storewide)'
    : order.couponCode
      ? `Coupon (${order.couponCode}${
          order.couponDiscountType === 'bogo'
            ? ' - 1+1 Offer'
            : order.couponDiscountType === 'percent' && order.couponDiscountValue
              ? ` - ${order.couponDiscountValue}%`
              : ''
        })`
      : 'Coupon Discount';
  const paymentStatusLabel = 'Payment Verified';
  const isOfflineBill = order.salesChannel === 'offline';

  async function handleDownloadPdfInvoice() {
    if (!order || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 15;
      const rightX = pageWidth - margin;
      let y = 16;

      // Header: Brand Logo + Contact Info (left) & Invoice Meta (right)
      const logo = await loadLogoPngDataUrl(
        '/assets/aistudio/ChatGPT_Image_Dec_12__2026__03_59_03_PM_78ba9596.webp'
      );
      if (logo) {
        const logoH = 14;
        const logoW = Math.min(48, Math.max(18, Math.round(logoH * logo.aspectRatio * 10) / 10));
        pdf.addImage(logo.dataUrl, 'PNG', margin, y, logoW, logoH);
        y += logoH + 5;
      } else {
        y = 18;
      }

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(85, 97, 87);
      pdf.text('Phone: +91 90913 33666', margin, y);
      pdf.text('support@blisskart.in', margin, y + 4.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(85, 97, 87);
      pdf.text('ORDER INVOICE', rightX, 18, { align: 'right' });

      pdf.setFont('courier', 'bold');
      pdf.setFontSize(13);
      pdf.setTextColor(22, 29, 24);
      pdf.text(order.invoiceNumber, rightX, 24.5, { align: 'right' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(85, 97, 87);
      pdf.text(`Order ID: ${order.orderNumber}`, rightX, 30, { align: 'right' });
      pdf.text(`Issued: ${issueDate}`, rightX, 34.5, { align: 'right' });

      y = Math.max(y + 9.5, 41);
      pdf.setDrawColor(26, 58, 42);
      pdf.setLineWidth(0.5);
      pdf.line(margin, y, rightX, y);
      y += 8;

      // Billing & Payment details
      const billStartY = y;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(85, 97, 87);
      pdf.text(isOfflineBill ? 'Billed To (Offline Store)' : 'Billed & Shipped To', margin, y);
      pdf.text(isOfflineBill ? 'Counter & Payment Details' : 'Payment & Dispatch Details', rightX, y, {
        align: 'right',
      });
      y += 5;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(22, 29, 24);
      pdf.text(order.customerName, margin, y);
      y += 4.5;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(57, 66, 59);
      const displayPhone =
        order.customerPhone && order.customerPhone !== '0000000000' ? order.customerPhone : '';
      const displayEmail =
        order.customerEmail && order.customerEmail !== 'walkin@offline.blisskart.in'
          ? order.customerEmail
          : '';
      const addrLines = [
        order.shippingAddress.line1,
        `${order.shippingAddress.city}, ${order.shippingAddress.state} ${order.shippingAddress.postalCode}`,
        displayPhone ? `${order.shippingAddress.country} · ${displayPhone}` : order.shippingAddress.country,
        displayEmail,
      ].filter(Boolean);
      for (const line of addrLines) {
        const wrapped = pdf.splitTextToSize(line, 95) as string[];
        for (const w of wrapped) {
          pdf.text(w, margin, y);
          y += 4.2;
        }
      }

      let rightY = billStartY + 5;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(26, 58, 42);
      pdf.text(paymentStatusLabel, rightX, rightY, { align: 'right' });
      rightY += 4.5;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(57, 66, 59);
      pdf.text(order.paymentVerification.gateway, rightX, rightY, { align: 'right' });
      rightY += 4.5;
      pdf.text(`Txn Ref: ${order.paymentVerification.transactionRef}`, rightX, rightY, {
        align: 'right',
      });
      if (order.trackingNumber) {
        rightY += 4.5;
        pdf.text(`Tracking: ${order.trackingNumber}`, rightX, rightY, { align: 'right' });
      }

      y = Math.max(y, rightY) + 6;

      // Items Table Header
      const colQtyX = 122;
      const colUnitX = 156;
      const colTotalX = rightX;

      pdf.setFillColor(242, 244, 240);
      pdf.rect(margin, y, rightX - margin, 8, 'F');
      pdf.setDrawColor(225, 229, 221);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, rightX, y);
      pdf.line(margin, y + 8, rightX, y + 8);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(74, 85, 77);
      pdf.text('Product Description', margin + 2, y + 5.3);
      pdf.text('Qty', colQtyX, y + 5.3, { align: 'right' });
      pdf.text('Unit Price', colUnitX, y + 5.3, { align: 'right' });
      pdf.text('Amount', colTotalX - 2, y + 5.3, { align: 'right' });
      y += 12;

      // Items Rows
      for (const item of order.items) {
        if (y > 255) {
          pdf.addPage();
          y = 20;
        }
        const nameLines = pdf.splitTextToSize(item.name, 90) as string[];
        const rowStartY = y;

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(22, 29, 24);
        for (const nl of nameLines) {
          pdf.text(nl, margin + 2, y);
          y += 4.3;
        }

        pdf.setFont('courier', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(85, 97, 87);
        pdf.text(`${item.sku} · ${item.unitLabel}`, margin + 2, y);

        pdf.setFont('courier', 'normal');
        pdf.setFontSize(9);
        pdf.setTextColor(22, 29, 24);
        pdf.text(String(item.quantity), colQtyX, rowStartY, { align: 'right' });
        pdf.text(formatPdfCurrency(item.unitPrice, order.currency), colUnitX, rowStartY, {
          align: 'right',
        });
        pdf.setFont('courier', 'bold');
        pdf.text(formatPdfCurrency(item.lineTotal, order.currency), colTotalX - 2, rowStartY, {
          align: 'right',
        });

        y += 3.5;
        pdf.setDrawColor(225, 229, 221);
        pdf.line(margin, y, rightX, y);
        y += 5;
      }

      // Totals Summary
      if (y > 240) {
        pdf.addPage();
        y = 20;
      }
      y += 3;
      const summaryLabelX = 128;

      const drawSummaryRow = (label: string, value: string, bold = false) => {
        pdf.setFont('helvetica', bold ? 'bold' : 'normal');
        pdf.setFontSize(bold ? 10.5 : 9);
        pdf.setTextColor(bold ? 22 : 85, bold ? 29 : 97, bold ? 24 : 87);
        pdf.text(label, summaryLabelX, y);

        pdf.setFont('courier', bold ? 'bold' : 'normal');
        pdf.setTextColor(bold ? 26 : 22, bold ? 58 : 29, bold ? 42 : 24);
        pdf.text(value, rightX - 2, y, { align: 'right' });
        y += bold ? 7 : 5;
      };

      drawSummaryRow('Taxable Subtotal', formatPdfCurrency(order.subtotal, order.currency));
      if (order.taxAmount > 0) {
        drawSummaryRow('CGST (2.5%)', formatPdfCurrency(halfTax, order.currency));
        drawSummaryRow('SGST (2.5%)', formatPdfCurrency(halfTax, order.currency));
      }
      drawSummaryRow(
        'Shipping',
        order.shippingFee === 0 ? 'Free' : formatPdfCurrency(order.shippingFee, order.currency)
      );
      if (discountAmount > 0) {
        drawSummaryRow(
          `Distributor Discount (${discountPercent}%)`,
          `- ${formatPdfCurrency(discountAmount, order.currency)}`
        );
      }
      if (couponDiscountAmount > 0) {
        drawSummaryRow(couponLabel, `- ${formatPdfCurrency(couponDiscountAmount, order.currency)}`);
      }

      pdf.setDrawColor(26, 58, 42);
      pdf.setLineWidth(0.5);
      pdf.line(summaryLabelX, y - 1.5, rightX, y - 1.5);
      y += 3.5;
      drawSummaryRow('Grand Total', formatPdfCurrency(order.totalAmount, order.currency), true);

      // Footer
      y += 8;
      pdf.setDrawColor(225, 229, 221);
      pdf.setLineWidth(0.3);
      pdf.line(margin, y, rightX, y);
      y += 5;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(107, 118, 108);
      pdf.text('Computer-generated order invoice · Bliss · +91 90913 33666', margin, y);

      pdf.save(`${order.invoiceNumber}.pdf`);
    } finally {
      setDownloadingPdf(false);
    }
  }

  function handlePrintInvoice() {
    window.print();
  }

  return (
    <div
      className="invoice-modal-backdrop fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="invoice-modal-card bg-white border border-[#E1E5DD] rounded-xl max-w-3xl w-full my-8 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Action Toolbar */}
        <div className="no-print px-6 py-4 bg-[#FAFBF9] border-b border-[#E1E5DD] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs font-medium text-[#1A3A2A]">
              {order.invoiceNumber}
            </span>
            <span className="text-xs font-medium text-[#556157]">
              Payment: {paymentStatusLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOfflineBill && (
              <button
                type="button"
                onClick={handlePrintInvoice}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#1A3A2A] bg-white border border-[#C7D2C5] rounded-lg hover:bg-[#F2F6F3] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Invoice</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPdfInvoice}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="p-1.5 text-[#556157] hover:text-[#161D18] rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Invoice Preview Content */}
        <div id="printable-invoice" className="p-8 space-y-7 text-[#161D18]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#E1E5DD]">
            <div>
              <img
                src="/assets/aistudio/ChatGPT_Image_Dec_12__2026__03_59_03_PM_78ba9596.webp"
                alt="Bliss"
                className="h-12 w-auto object-contain mb-2"
              />
              <p className="text-xs text-[#556157] font-mono mt-1">
                Phone: +91 90913 33666
              </p>
              <p className="text-xs text-[#556157] font-mono mt-0.5">
                support@blisskart.in
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold tracking-wider text-[#556157]">ORDER INVOICE</p>
              <p className="font-mono text-lg font-semibold text-[#161D18] mt-0.5">
                {order.invoiceNumber}
              </p>
              <p className="text-xs text-[#556157] font-mono">Order ID: {order.orderNumber}</p>
              <p className="text-xs text-[#556157]">Issued: {issueDate}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-[#556157]">
                {isOfflineBill ? 'Billed To (Offline Store)' : 'Billed & Shipped To'}
              </p>
              <p className="text-sm font-semibold text-[#161D18]">{order.customerName}</p>
              <p className="text-[#39423B]">{order.shippingAddress.line1}</p>
              <p className="text-[#39423B]">
                {order.shippingAddress.city}, {order.shippingAddress.state}{' '}
                {order.shippingAddress.postalCode}
              </p>
              <p className="text-[#39423B]">
                {order.shippingAddress.country}
                {order.customerPhone && order.customerPhone !== '0000000000'
                  ? ` · ${order.customerPhone}`
                  : ''}
              </p>
              {order.customerEmail && order.customerEmail !== 'walkin@offline.blisskart.in' && (
                <p className="text-[#556157]">{order.customerEmail}</p>
              )}
            </div>

            <div className="sm:text-right space-y-1">
              <p className="font-semibold text-[#556157]">
                {isOfflineBill ? 'Counter & Payment Details' : 'Payment & Dispatch Details'}
              </p>
              <p className="inline-flex items-center gap-1.5 font-medium text-[#1A3A2A]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{paymentStatusLabel}</span>
              </p>
              <p className="text-[#39423B]">{order.paymentVerification.gateway}</p>
              <p className="font-mono text-[#556157]">
                Txn Ref: {order.paymentVerification.transactionRef}
              </p>
              {order.trackingNumber && (
                <p className="font-mono text-[#556157]">Tracking: {order.trackingNumber}</p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-y border-[#E1E5DD] bg-[#FAFBF9] text-xs font-semibold text-[#4A554D]">
                  <th className="py-2.5 px-3">Product Description</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E5DD] text-sm">
                {order.items.map((item) => (
                  <tr key={`${item.productId}-${item.sku}`}>
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#161D18]">{item.name}</p>
                      <p className="text-xs text-[#556157] font-mono">
                        {item.sku} · {item.unitLabel}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(item.unitPrice, order.currency)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-medium tabular-nums">
                      {formatCurrency(item.lineTotal, order.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end pt-2">
            <div className="w-full sm:w-64 space-y-1.5 text-xs">
              <div className="flex justify-between text-[#556157]">
                <span>Taxable Subtotal</span>
                <span className="font-mono tabular-nums text-[#161D18]">
                  {formatCurrency(order.subtotal, order.currency)}
                </span>
              </div>
              {order.taxAmount > 0 && (
                <>
                  <div className="flex justify-between text-[#556157]">
                    <span>CGST (2.5%)</span>
                    <span className="font-mono tabular-nums text-[#161D18]">
                      {formatCurrency(halfTax, order.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#556157]">
                    <span>SGST (2.5%)</span>
                    <span className="font-mono tabular-nums text-[#161D18]">
                      {formatCurrency(halfTax, order.currency)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-[#556157]">
                <span>Shipping</span>
                <span className="font-mono tabular-nums text-[#161D18]">
                  {order.shippingFee === 0 ? 'Free' : formatCurrency(order.shippingFee, order.currency)}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-[#1A3A2A] font-medium">
                  <span>Distributor Discount ({discountPercent}%)</span>
                  <span className="font-mono tabular-nums">
                    - {formatCurrency(discountAmount, order.currency)}
                  </span>
                </div>
              )}
              {couponDiscountAmount > 0 && (
                <div className="flex justify-between text-[#1A3A2A] font-medium">
                  <span>{couponLabel}</span>
                  <span className="font-mono tabular-nums">
                    - {formatCurrency(couponDiscountAmount, order.currency)}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-[#1A3A2A] flex justify-between text-sm font-semibold text-[#161D18]">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums text-[#1A3A2A]">
                  {formatCurrency(order.totalAmount, order.currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
