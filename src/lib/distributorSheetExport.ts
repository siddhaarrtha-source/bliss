import type { Workbook } from 'exceljs';
import {
  normalizeDistributorDiscountPercent,
  type DistributorRecord,
} from '../shared/catalog';

export interface DistributorSheetExportItem {
  distributor: DistributorRecord;
  aadhaarFront: string | null;
  aadhaarBack: string | null;
  panCard: string | null;
}

interface NormalizedExcelImage {
  base64: string;
  extension: 'jpeg' | 'png';
  width: number;
  height: number;
}

function formatIsoDisplay(raw?: string): string {
  if (!raw) return '—';
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return raw;
  return new Date(parsed).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatAadhaarGrouped(aadhaar: string): string {
  const digits = (aadhaar || '').replace(/\D/g, '');
  if (!digits) return '—';
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function fitDimensions(
  naturalW: number,
  naturalH: number,
  maxW: number,
  maxH: number
): { width: number; height: number } {
  const w = naturalW > 0 ? naturalW : maxW;
  const h = naturalH > 0 ? naturalH : maxH;
  const scale = Math.min(maxW / w, maxH / h, 1);
  return {
    width: Math.max(40, Math.round(w * scale)),
    height: Math.max(30, Math.round(h * scale)),
  };
}

async function normalizeImageForExcel(
  dataUrl: string | null
): Promise<NormalizedExcelImage | null> {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return null;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = dataUrl;
    });

    const naturalW = img.naturalWidth || 480;
    const naturalH = img.naturalHeight || 320;
    const canvas = document.createElement('canvas');
    const maxCanvasW = 640;
    const maxCanvasH = 480;
    const renderSize = fitDimensions(naturalW, naturalH, maxCanvasW, maxCanvasH);
    canvas.width = renderSize.width;
    canvas.height = renderSize.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
    const commaIdx = jpegUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? jpegUrl.slice(commaIdx + 1) : jpegUrl;
    if (!base64) return null;

    const cellSize = fitDimensions(naturalW, naturalH, 174, 138);
    return {
      base64,
      extension: 'jpeg',
      width: cellSize.width,
      height: cellSize.height,
    };
  } catch {
    return null;
  }
}

async function resolveWorkbookConstructor(): Promise<typeof Workbook> {
  const mod = (await import('exceljs')) as unknown as {
    Workbook?: typeof Workbook;
    default?: { Workbook?: typeof Workbook };
  };
  const Ctor = mod.Workbook || mod.default?.Workbook;
  if (!Ctor) {
    throw new Error('Unable to initialize Excel spreadsheet generator.');
  }
  return Ctor;
}

export async function exportDistributorsSheetWithKycImages(
  items: DistributorSheetExportItem[]
): Promise<void> {
  const WorkbookCtor = await resolveWorkbookConstructor();
  const workbook = new WorkbookCtor();
  workbook.creator = 'Bliss Organic Foods Admin';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Distributors & KYC', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: '#', key: 'rowNum', width: 6 },
    { header: 'Distributor Code', key: 'distributorCode', width: 20 },
    { header: 'Approval Status', key: 'status', width: 16 },
    { header: 'Discount (%)', key: 'discountPercent', width: 14 },
    { header: 'Full Name', key: 'fullName', width: 24 },
    { header: 'Business / Agency', key: 'businessName', width: 24 },
    { header: 'Email Address', key: 'email', width: 30 },
    { header: 'Mobile Phone', key: 'phone', width: 16 },
    { header: 'Street Address', key: 'addressLine1', width: 28 },
    { header: 'City', key: 'city', width: 16 },
    { header: 'State', key: 'state', width: 16 },
    { header: 'PIN Code', key: 'postalCode', width: 12 },
    { header: 'Full Address', key: 'fullAddress', width: 38 },
    { header: 'Aadhaar Number', key: 'aadhaarNumber', width: 20 },
    { header: 'PAN Number', key: 'panNumber', width: 16 },
    { header: 'Aadhaar Card Front', key: 'aadhaarFront', width: 28 },
    { header: 'Aadhaar Card Back', key: 'aadhaarBack', width: 28 },
    { header: 'PAN Card Image', key: 'panCard', width: 28 },
    { header: 'Applied Date', key: 'createdAt', width: 22 },
    { header: 'Approved By', key: 'approvedBy', width: 20 },
    { header: 'Approved Date', key: 'approvedAt', width: 22 },
    { header: 'Rejection / Suspension Reason', key: 'rejectionReason', width: 28 },
    { header: 'Account UID', key: 'uid', width: 30 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1A3A2A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD4DBD1' } },
      bottom: { style: 'thin', color: { argb: 'FFD4DBD1' } },
      left: { style: 'thin', color: { argb: 'FFD4DBD1' } },
      right: { style: 'thin', color: { argb: 'FFD4DBD1' } },
    };
  });

  for (let i = 0; i < items.length; i += 1) {
    const { distributor: d, aadhaarFront, aadhaarBack, panCard } = items[i];
    const [frontNorm, backNorm, panNorm] = await Promise.all([
      normalizeImageForExcel(aadhaarFront),
      normalizeImageForExcel(aadhaarBack),
      normalizeImageForExcel(panCard),
    ]);

    const fullAddress = [d.addressLine1, d.city, d.state, d.postalCode]
      .filter(Boolean)
      .join(', ');

    const row = sheet.addRow({
      rowNum: i + 1,
      distributorCode: d.distributorCode || 'Pending Code',
      status:
        d.status === 'approved'
          ? 'Approved'
          : d.status === 'pending'
            ? 'Pending Approval'
            : d.status === 'rejected'
              ? 'Rejected'
              : 'Suspended',
      discountPercent: `${normalizeDistributorDiscountPercent(d.discountPercent)}%`,
      fullName: d.fullName || '—',
      businessName: d.businessName || 'Individual Partner',
      email: d.email || '—',
      phone: d.phone || '—',
      addressLine1: d.addressLine1 || '—',
      city: d.city || '—',
      state: d.state || '—',
      postalCode: d.postalCode || '—',
      fullAddress: fullAddress || '—',
      aadhaarNumber: formatAadhaarGrouped(d.aadhaarNumber),
      panNumber: d.panNumber || '—',
      aadhaarFront: frontNorm ? '' : 'Unavailable',
      aadhaarBack: backNorm ? '' : 'Unavailable',
      panCard: panNorm ? '' : 'Unavailable',
      createdAt: formatIsoDisplay(d.createdAt),
      approvedBy: d.approvedBy || '—',
      approvedAt: formatIsoDisplay(d.approvedAtIso),
      rejectionReason: d.rejectionReason || '—',
      uid: d.uid,
    });

    const hasAnyImage = Boolean(frontNorm || backNorm || panNorm);
    row.height = hasAnyImage ? 122 : 28;

    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 ? 'center' : 'left',
        wrapText: true,
      };
      cell.font = { size: 10, color: { argb: 'FF161D18' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE1E5DD' } },
        bottom: { style: 'thin', color: { argb: 'FFE1E5DD' } },
        left: { style: 'thin', color: { argb: 'FFE1E5DD' } },
        right: { style: 'thin', color: { argb: 'FFE1E5DD' } },
      };
    });

    const rowZeroIdx = row.number - 1;
    const imageSlots: Array<{ img: NormalizedExcelImage | null; colZeroIdx: number }> = [
      { img: frontNorm, colZeroIdx: 15 },
      { img: backNorm, colZeroIdx: 16 },
      { img: panNorm, colZeroIdx: 17 },
    ];

    for (const slot of imageSlots) {
      if (!slot.img) continue;
      const imgId = workbook.addImage({
        base64: slot.img.base64,
        extension: slot.img.extension,
      });
      sheet.addImage(imgId, {
        tl: { col: slot.colZeroIdx + 0.08, row: rowZeroIdx + 0.08 },
        ext: { width: slot.img.width, height: slot.img.height },
        editAs: 'oneCell',
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `blisskart-distributors-kyc-sheet-${today}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
