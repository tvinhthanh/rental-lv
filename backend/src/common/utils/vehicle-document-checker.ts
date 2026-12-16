import { PrismaService } from '@/prisma/prisma.service';

/**
 * Kiểm tra xe có đủ giấy tờ bắt buộc không
 * @param prisma PrismaService instance
 * @param vehicleId ID của xe
 * @returns { isValid: boolean, missingDocs: string[] }
 */
export async function checkVehicleDocumentsComplete(
    prisma: PrismaService,
    vehicleId: string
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
        const doc = documents.find((d: any) => d.docType === requiredType);

        if (!doc) {
            missingDocs.push(requiredType);
            continue;
        }

        // Kiểm tra giấy tờ còn hạn (nếu có expiresAt)
        if (doc.expiresAt) {
            const now = new Date();
            if (doc.expiresAt < now) {
                missingDocs.push(`${requiredType} (đã hết hạn)`);
            }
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
