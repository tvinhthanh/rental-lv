import { PrismaService } from '@/prisma/prisma.service';

/**
 * Kiểm tra xe có đủ giấy tờ bắt buộc không
 * @param prisma PrismaService instance
 * @param vehicleId ID của xe
 * @returns { isValid: boolean, missingDocs: string[] }
 */
export async function checkVehicleDocumentsComplete(
    prisma: PrismaService,
    vehicleId: string,
    /** Documents must not expire before this instant (the rental's return time); default now. */
    validUntil: Date = new Date()
): Promise<{ isValid: boolean; missingDocs: string[] }> {
    // Danh sách giấy tờ bắt buộc
    const requiredDocTypes = ['REGISTRATION', 'INSURANCE']; // Đăng kiểm, Bảo hiểm

    const documents = await prisma.vehicleDocument.findMany({
        where: {
            vehicleId,
            docType: { in: requiredDocTypes }
        }
    });

    const missingDocs: string[] = [];

    for (const requiredType of requiredDocTypes) {
        // Any copy of the type that is still valid counts (an old expired copy next to a renewed one
        // used to fail the check depending on which came first), as in documentReadyVehicleIds.
        const docs = documents.filter((d: any) => d.docType === requiredType);

        if (!docs.length) {
            missingDocs.push(requiredType);
            continue;
        }

        const valid = docs.some((d: any) => !d.expiresAt || new Date(d.expiresAt) >= validUntil);
        if (!valid) {
            const expiredNow = docs.every((d: any) => new Date(d.expiresAt) < new Date());
            missingDocs.push(`${requiredType} (${expiredNow ? 'đã hết hạn' : 'hết hạn trước ngày trả xe'})`);
        }
    }

    return {
        isValid: missingDocs.length === 0,
        missingDocs
    };
}


export const REQUIRED_VEHICLE_DOC_TYPES = ['REGISTRATION', 'INSURANCE'];

/**
 * Ids of vehicles that have every required document and none expired, decided in one query
 * so callers can filter before paging (filtering a page afterwards gave short pages and a wrong total).
 */
export async function documentReadyVehicleIds(prisma: PrismaService): Promise<string[]> {
    const docs = await prisma.vehicleDocument.findMany({
        where: {
            docType: { in: REQUIRED_VEHICLE_DOC_TYPES },
            OR: [{ expiresAt: null }, { expiresAt: { isSet: false } }, { expiresAt: { gte: new Date() } }],
        },
        select: { vehicleId: true, docType: true },
    });
    const byVehicle = new Map<string, Set<string>>();
    for (const d of docs) {
        const set = byVehicle.get(d.vehicleId) ?? new Set<string>();
        set.add(d.docType);
        byVehicle.set(d.vehicleId, set);
    }
    return [...byVehicle].filter(([, set]) => REQUIRED_VEHICLE_DOC_TYPES.every((t) => set.has(t))).map(([id]) => id);
}
