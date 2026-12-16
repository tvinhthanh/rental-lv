/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from 'fs';
import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PdfPrinter = require('pdfmake');

/** Company details printed as Party A. Read from SystemConfig (admin › Cài đặt › Hợp đồng). */
export interface CompanyInfo {
    name: string;
    address?: string;
    phone?: string;
    email?: string;
    taxCode?: string;
    representative?: string;
    representativeTitle?: string;
}

export interface ContractPdfInput {
    company: CompanyInfo;
    contract: {
        contractNo: string;
        status: string;
        createdAt: Date;
        startDate: Date;
        endDate: Date;
        totalAmount: number;
        depositAmount?: number | null;
        terms: string;
        notes?: string | null;
        customerSignature?: string | null;
        employeeSignature?: string | null;
        signedBy?: string | null;
        createdBy?: string | null;
        signedAt?: Date | null;
    };
    booking: {
        bookingCode: string;
        baseAmount: number;
        discountAmount: number;
        customer: any;
        vehicle: any;
        branch: any;
        returnBranch?: any;
    };
}

const TZ = 'Asia/Ho_Chi_Minh';
const INK = '#111827';
const MUTED = '#4b5563';
const RULE = '#9ca3af';

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const money = (n: number) => `${Math.round(n || 0).toLocaleString('vi-VN')} đồng`;

function datePart(d: Date) {
    const parts = new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return { day: get('day'), month: get('month'), year: get('year') };
}
const fmtDate = (d: Date) => {
    const p = datePart(d);
    return `${p.day}/${p.month}/${p.year}`;
};
const fmtDateTime = (d: Date) =>
    `${new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d)} ngày ${fmtDate(d)}`;

/** Rental days, counted the same way as the price: started days are charged in full. */
export const rentalDays = (from: Date, to: Date) => Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86_400_000));

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readTriple(n: number, full: boolean): string {
    const h = Math.floor(n / 100);
    const t = Math.floor((n % 100) / 10);
    const u = n % 10;
    const out: string[] = [];
    if (full || h > 0) out.push(`${DIGITS[h]} trăm`);
    if (t > 1) out.push(`${DIGITS[t]} mươi`);
    else if (t === 1) out.push('mười');
    else if (u > 0 && (full || h > 0)) out.push('lẻ');
    if (u > 0) {
        if (u === 1 && t > 1) out.push('mốt');
        else if (u === 5 && t > 0) out.push('lăm');
        else if (u === 4 && t > 1) out.push('tư');
        else out.push(DIGITS[u]);
    }
    return out.join(' ');
}

/** 1250000 → "Một triệu hai trăm năm mươi nghìn đồng". */
export function vndInWords(amount: number): string {
    let n = Math.round(Math.abs(amount || 0));
    if (n === 0) return 'Không đồng';
    const units = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];
    const groups: number[] = [];
    while (n > 0) {
        groups.push(n % 1000);
        n = Math.floor(n / 1000);
    }
    const words: string[] = [];
    for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i] === 0) continue;
        words.push(readTriple(groups[i], i < groups.length - 1) + units[i]);
    }
    const s = words.join(' ').replace(/\s+/g, ' ').trim();
    return s.charAt(0).toUpperCase() + s.slice(1) + ' đồng';
}

// ---------------------------------------------------------------------------
// Fonts: Times New Roman is the norm for Vietnamese contracts; fall back to Roboto (shipped with pdfmake).
// ---------------------------------------------------------------------------

let cachedFonts: { fonts: Record<string, any>; family: string } | null = null;

function resolveFonts() {
    if (cachedFonts) return cachedFonts;
    const candidates: { family: string; dir: string; files: [string, string, string, string] }[] = [
        { family: 'Times', dir: path.join(process.cwd(), 'assets', 'fonts'), files: ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf'] },
        { family: 'Times', dir: 'C:/Windows/Fonts', files: ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf'] },
        { family: 'Times', dir: '/usr/share/fonts/truetype/msttcorefonts', files: ['Times_New_Roman.ttf', 'Times_New_Roman_Bold.ttf', 'Times_New_Roman_Italic.ttf', 'Times_New_Roman_Bold_Italic.ttf'] },
        { family: 'Tinos', dir: '/usr/share/fonts/truetype/croscore', files: ['Tinos-Regular.ttf', 'Tinos-Bold.ttf', 'Tinos-Italic.ttf', 'Tinos-BoldItalic.ttf'] },
        { family: 'Roboto', dir: path.join(path.dirname(require.resolve('pdfmake/package.json')), 'build', 'fonts', 'Roboto'), files: ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Italic.ttf', 'Roboto-MediumItalic.ttf'] },
    ];
    for (const c of candidates) {
        const [normal, bold, italics, bolditalics] = c.files.map((f) => path.join(c.dir, f));
        if (!fs.existsSync(normal)) continue;
        const pick = (p: string) => (fs.existsSync(p) ? p : normal);
        cachedFonts = { family: c.family, fonts: { [c.family]: { normal, bold: pick(bold), italics: pick(italics), bolditalics: pick(bolditalics) } } };
        return cachedFonts;
    }
    throw new Error('No font with Vietnamese glyphs found for the contract PDF');
}

// ---------------------------------------------------------------------------
// Default terms. Articles 1–3 (vehicle, term, price) are generated from the booking, so these start at 4.
// ---------------------------------------------------------------------------

export const DEFAULT_CONTRACT_TERMS = `Điều 4. Quyền và nghĩa vụ của Bên A
- Giao xe đúng thời gian, địa điểm; xe ở tình trạng kỹ thuật tốt, đủ giấy đăng ký, đăng kiểm và bảo hiểm bắt buộc còn hiệu lực.
- Hướng dẫn Bên B cách sử dụng xe; hỗ trợ khi xe gặp sự cố kỹ thuật không do lỗi của Bên B.
- Nhận lại xe và hoàn trả tiền đặt cọc sau khi trừ các khoản phát sinh (nếu có) theo biên bản nhận lại xe.
- Được quyền thu hồi xe khi Bên B vi phạm nghiêm trọng hợp đồng hoặc sử dụng xe vào mục đích trái pháp luật.

Điều 5. Quyền và nghĩa vụ của Bên B
- Xuất trình giấy phép lái xe hợp lệ và giấy tờ tùy thân bản gốc khi nhận xe.
- Sử dụng xe đúng mục đích, không cho thuê lại, cầm cố, thế chấp; không chở hàng cấm, không đua xe.
- Không để người không có giấy phép lái xe phù hợp điều khiển xe.
- Tự chịu trách nhiệm và chi phí đối với các vi phạm luật giao thông trong thời gian thuê, kể cả vi phạm bị phát hiện qua hình ảnh sau khi trả xe.
- Trả xe đúng thời gian, địa điểm, với mức nhiên liệu như khi nhận.

Điều 6. Phụ phí và bồi thường
- Trả xe trễ: tính thêm theo đơn giá ngày thuê cho mỗi ngày hoặc phần ngày trễ, trừ khi được Bên A đồng ý gia hạn bằng văn bản.
- Thiếu nhiên liệu, vượt số km cho phép, vệ sinh xe: tính theo bảng phụ phí niêm yết tại chi nhánh.
- Xe hư hỏng, mất mát phụ tùng do lỗi của Bên B: Bên B chịu chi phí sửa chữa thực tế tại xưởng do Bên A chỉ định và chi phí xe nằm xưởng.
- Khi xảy ra tai nạn, Bên B phải báo ngay cho Bên A và cơ quan chức năng, giữ nguyên hiện trường và phối hợp làm thủ tục bảo hiểm.

Điều 7. Chấm dứt hợp đồng
- Bên B hủy trước thời điểm nhận xe: được hoàn tiền đặt cọc theo chính sách hủy tại thời điểm đặt xe.
- Hợp đồng chấm dứt khi Bên B trả xe, hai bên ký biên bản nhận lại xe và thanh toán xong mọi khoản.

Điều 8. Điều khoản chung
- Hai bên cam kết thực hiện đúng các điều khoản đã thỏa thuận. Mọi sửa đổi, bổ sung phải được lập thành văn bản và có chữ ký của hai bên.
- Tranh chấp phát sinh được giải quyết trước hết bằng thương lượng; nếu không thành, một trong hai bên có quyền khởi kiện tại Tòa án nhân dân có thẩm quyền.`;

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

function infoTable(rows: [string, string][]) {
    return {
        margin: [0, 2, 0, 6],
        layout: 'noBorders',
        table: {
            widths: [150, '*'],
            body: rows.map(([k, v]) => [{ text: k, color: MUTED }, { text: v || '—' }]),
        },
    };
}

const bullet = (text: string) => ({ columns: [{ width: 10, text: '–' }, { width: '*', text, alignment: 'justify' }], margin: [8, 0, 0, 1] });

/** Free-text terms → PDF blocks: "Điều n." lines become headings, "- " lines become bullets. */
function termsBlocks(terms: string) {
    return terms
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((t) => {
            if (/^Điều\s+\d+/i.test(t)) return { text: t, bold: true, margin: [0, 8, 0, 2] };
            if (/^[-•–]\s*/.test(t)) return bullet(t.replace(/^[-•–]\s*/, ''));
            return { text: t, alignment: 'justify', margin: [0, 0, 0, 2] };
        });
}

function signatureColumn(title: string, image: string | null | undefined, name: string | null | undefined) {
    const stack: any[] = [
        { text: title, bold: true },
        { text: '(Ký, ghi rõ họ tên)', italics: true, color: MUTED, fontSize: 10 },
    ];
    if (image && /^data:image\/(png|jpeg);base64,/.test(image)) stack.push({ image, fit: [160, 70], alignment: 'center', margin: [0, 6, 0, 0] });
    else stack.push({ text: ' ', margin: [0, 0, 0, 58] });
    stack.push({ text: name || ' ', bold: true, margin: [0, 4, 0, 0] });
    return { width: '*', stack, alignment: 'center' };
}

export function buildContractDocDefinition(input: ContractPdfInput) {
    const { company, contract: c, booking: b } = input;
    const { family } = resolveFonts();
    const customer = b.customer ?? {};
    const vehicle = b.vehicle ?? {};
    const branch = b.branch ?? {};
    const returnBranch = b.returnBranch ?? branch;
    const made = datePart(c.createdAt);
    const days = rentalDays(c.startDate, c.endDate);
    const deposit = c.depositAmount ?? 0;
    const partyARep = c.signedBy || c.createdBy || company.representative || '';

    const brand = vehicle.brand?.name as string | undefined;
    // Names often already start with the brand ("Toyota Camry"): do not print it twice.
    const vehicleName = brand && !String(vehicle.name ?? '').toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${vehicle.name}` : vehicle.name;
    const branchLabel = branch.name ? (/^chi nhánh/i.test(branch.name) ? branch.name : `Chi nhánh ${branch.name}`) : '';
    const watermark =
        c.status === 'DRAFT' ? { text: 'BẢN NHÁP', color: '#9ca3af', opacity: 0.12, bold: true }
            : c.status === 'CANCELLED' ? { text: 'ĐÃ HỦY', color: '#b91c1c', opacity: 0.14, bold: true }
                : undefined;

    const priceRows: any[] = [
        [{ text: 'Khoản mục', bold: true }, { text: 'Số tiền', bold: true, alignment: 'right' }],
        [`Tiền thuê xe (${days} ngày)`, { text: money(b.baseAmount), alignment: 'right' }],
    ];
    if (b.discountAmount > 0) priceRows.push(['Giảm giá / khuyến mãi', { text: `- ${money(b.discountAmount)}`, alignment: 'right' }]);
    priceRows.push([{ text: 'Tổng giá trị hợp đồng', bold: true }, { text: money(c.totalAmount), bold: true, alignment: 'right' }]);
    priceRows.push(['Tiền đặt cọc', { text: money(deposit), alignment: 'right' }]);

    const content: any[] = [
        {
            columns: [
                {
                    width: '45%',
                    stack: [
                        { text: company.name.toUpperCase(), bold: true },
                        branchLabel ? { text: branchLabel, fontSize: 10 } : '',
                        { canvas: [{ type: 'line', x1: 50, y1: 3, x2: 150, y2: 3, lineWidth: 0.6 }], margin: [0, 0, 0, 4] },
                        { text: `Số: ${c.contractNo}`, fontSize: 11 },
                    ],
                    alignment: 'center',
                },
                {
                    width: '55%',
                    stack: [
                        { text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', bold: true },
                        { text: 'Độc lập - Tự do - Hạnh phúc', bold: true },
                        { canvas: [{ type: 'line', x1: 75, y1: 3, x2: 210, y2: 3, lineWidth: 0.6 }] },
                    ],
                    alignment: 'center',
                },
            ],
        },
        {
            text: `${branch.city || 'TP. Hồ Chí Minh'}, ngày ${made.day} tháng ${made.month} năm ${made.year}`,
            italics: true,
            alignment: 'right',
            margin: [0, 10, 0, 18],
        },
        { text: 'HỢP ĐỒNG THUÊ XE Ô TÔ TỰ LÁI', fontSize: 17, bold: true, alignment: 'center' },
        { text: `(Kèm đơn đặt xe ${b.bookingCode})`, italics: true, alignment: 'center', color: MUTED, margin: [0, 2, 0, 14] },

        {
            italics: true,
            margin: [0, 0, 0, 8],
            stack: [
                '- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015;',
                '- Căn cứ Luật Thương mại số 36/2005/QH11 ngày 14/06/2005;',
                '- Căn cứ nhu cầu và khả năng của hai bên.',
            ],
        },
        { text: `Hôm nay, ngày ${made.day} tháng ${made.month} năm ${made.year}, tại ${branch.address || branch.name || '...'}, chúng tôi gồm:`, margin: [0, 0, 0, 6] },

        { text: 'BÊN CHO THUÊ (sau đây gọi là Bên A)', bold: true, margin: [0, 4, 0, 0] },
        infoTable([
            ['Đơn vị', company.name],
            ['Địa chỉ', company.address || branch.address || ''],
            ['Mã số thuế', company.taxCode || ''],
            ['Điện thoại', branch.phone || company.phone || ''],
            ['Đại diện', [partyARep, partyARep ? company.representativeTitle || 'Nhân viên chi nhánh' : ''].filter(Boolean).join(' — Chức vụ: ')],
        ]),

        { text: 'BÊN THUÊ (sau đây gọi là Bên B)', bold: true, margin: [0, 4, 0, 0] },
        infoTable([
            ['Họ và tên', customer.fullName || ''],
            ['Số CCCD/CMND', customer.nationalId || ''],
            ['Giấy phép lái xe', [customer.driverLicenseNo, customer.driverLicenseExpiry ? `có giá trị đến ${fmtDate(new Date(customer.driverLicenseExpiry))}` : ''].filter(Boolean).join(', ')],
            ['Địa chỉ', customer.address || ''],
            ['Điện thoại', customer.phone || ''],
            ['Email', customer.email || ''],
        ]),

        { text: 'Hai bên thống nhất ký kết hợp đồng thuê xe với các điều khoản sau:', margin: [0, 4, 0, 4] },

        { text: 'Điều 1. Xe cho thuê', bold: true, margin: [0, 6, 0, 2] },
        { text: 'Bên A đồng ý cho Bên B thuê xe ô tô (không kèm người lái) với thông tin như sau:' },
        {
            margin: [0, 4, 0, 4],
            table: {
                widths: ['25%', '25%', '25%', '25%'],
                body: [
                    [{ text: 'Nhãn hiệu, tên xe', color: MUTED }, vehicleName || '—', { text: 'Biển số', color: MUTED }, { text: vehicle.licensePlate || '—', bold: true }],
                    [{ text: 'Loại xe', color: MUTED }, vehicle.vehicleType || '—', { text: 'Màu sơn', color: MUTED }, vehicle.color || '—'],
                    [{ text: 'Số chỗ ngồi', color: MUTED }, vehicle.seatCount ? `${vehicle.seatCount} chỗ` : '—', { text: 'Năm sản xuất', color: MUTED }, vehicle.year ? String(vehicle.year) : '—'],
                    [{ text: 'Hộp số', color: MUTED }, vehicle.transmission || '—', { text: 'Nhiên liệu', color: MUTED }, vehicle.fuelType || '—'],
                ],
            },
            layout: { hLineColor: () => RULE, vLineColor: () => RULE, hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingTop: () => 3, paddingBottom: () => 3 },
        },
        { text: 'Tình trạng xe, số km và mức nhiên liệu khi giao được ghi trong biên bản giao xe, là phần không tách rời của hợp đồng này.', italics: true, color: MUTED, fontSize: 10.5 },

        { text: 'Điều 2. Thời hạn và địa điểm giao, trả xe', bold: true, margin: [0, 8, 0, 2] },
        infoTable([
            ['Thời gian nhận xe', fmtDateTime(c.startDate)],
            ['Thời gian trả xe', fmtDateTime(c.endDate)],
            ['Thời hạn thuê', `${days} ngày`],
            ['Nơi nhận xe', [branch.name, branch.address].filter(Boolean).join(' — ')],
            ['Nơi trả xe', [returnBranch.name, returnBranch.address].filter(Boolean).join(' — ')],
        ]),

        { text: 'Điều 3. Giá thuê, đặt cọc và thanh toán', bold: true, margin: [0, 6, 0, 4] },
        {
            table: { widths: ['*', 170], body: priceRows },
            layout: { hLineColor: () => RULE, vLineColor: () => RULE, hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingTop: () => 3, paddingBottom: () => 3, fillColor: (i: number) => (i === 0 ? '#f3f4f6' : null) },
        },
        { text: [{ text: 'Bằng chữ: ', italics: true }, { text: `${vndInWords(c.totalAmount)}.`, italics: true }], margin: [0, 4, 0, 2] },
        bullet('Tiền đặt cọc được nộp khi nhận xe và hoàn trả khi kết thúc hợp đồng, sau khi trừ các khoản phát sinh (nếu có).'),
        bullet('Phần tiền thuê còn lại và các phụ phí (nếu có) được thanh toán khi trả xe, bằng tiền mặt, chuyển khoản hoặc thẻ. Bên A xuất hóa đơn cho toàn bộ số tiền thực thu.'),

        ...termsBlocks(c.terms),
    ];

    if (c.notes?.trim()) {
        content.push({ text: 'Thỏa thuận khác', bold: true, margin: [0, 8, 0, 2] }, { text: c.notes.trim(), alignment: 'justify' });
    }

    content.push(
        { text: 'Hợp đồng được lập thành 02 (hai) bản có giá trị pháp lý như nhau, mỗi bên giữ 01 (một) bản, có hiệu lực kể từ thời điểm hai bên ký.', margin: [0, 10, 0, 16], alignment: 'justify' },
        {
            unbreakable: true,
            columns: [
                signatureColumn('ĐẠI DIỆN BÊN A', c.employeeSignature, partyARep),
                signatureColumn('BÊN B', c.customerSignature, customer.fullName),
            ],
        },
    );
    if (c.signedAt) {
        content.push({ text: `Ký điện tử lúc ${fmtDateTime(c.signedAt)}`, fontSize: 9, color: MUTED, alignment: 'center', margin: [0, 10, 0, 0] });
    }

    return {
        pageSize: 'A4',
        pageMargins: [64, 48, 56, 54],
        watermark,
        info: { title: `Hợp đồng thuê xe ${c.contractNo}`, author: company.name, subject: 'Hợp đồng thuê xe ô tô tự lái', creator: company.name },
        footer: (page: number, pages: number) => ({
            margin: [64, 16, 56, 0],
            columns: [
                { text: `Hợp đồng số ${c.contractNo}`, fontSize: 8.5, color: MUTED },
                { text: `Trang ${page}/${pages}`, fontSize: 8.5, color: MUTED, alignment: 'right' },
            ],
        }),
        content,
        defaultStyle: { font: family, fontSize: 12, lineHeight: 1.25, color: INK },
    };
}

export function renderContractPdf(input: ContractPdfInput): Promise<Buffer> {
    const { fonts } = resolveFonts();
    const printer = new PdfPrinter(fonts);
    const doc = printer.createPdfKitDocument(buildContractDocDefinition(input));
    return new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        doc.end();
    });
}
