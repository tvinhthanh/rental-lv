import { ForbiddenException, Global, Injectable, Module, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

export const STAFF_ROLES = ['ADMIN', 'EMPLOYEE'] as const;

export interface AuthUser {
    id: string;
    email: string;
    role: string;
}

export const isStaff = (user?: AuthUser | null) => !!user && (STAFF_ROLES as readonly string[]).includes(user.role);
export const isAdmin = (user?: AuthUser | null) => user?.role === 'ADMIN';

/**
 * Ownership checks for customer-facing routes: staff see everything,
 * everyone else only the records tied to their own Customer profile.
 */
@Injectable()
export class AccessService {
    constructor(private readonly prisma: PrismaService) { }

    /** Customer id of the logged-in user, or null if they have no customer profile yet. */
    async customerIdOf(user: AuthUser): Promise<string | null> {
        const c = await this.prisma.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
        return c?.id ?? null;
    }

    /** For list endpoints: staff keep their filter; customers are pinned to their own id. */
    async scopeCustomerId(user: AuthUser, requested?: string): Promise<string | undefined> {
        if (isStaff(user)) return requested;
        const own = await this.customerIdOf(user);
        if (!own) throw new ForbiddenException('No customer profile for this account');
        return own;
    }

    assertSelfOrStaff(user: AuthUser, userId: string) {
        if (!isStaff(user) && user.id !== userId) throw new ForbiddenException();
    }

    async assertOwnsCustomer(user: AuthUser, customerId: string) {
        if (isStaff(user)) return;
        if ((await this.customerIdOf(user)) !== customerId) throw new ForbiddenException();
    }

    async assertOwnsBooking(user: AuthUser, bookingId: string) {
        if (isStaff(user)) return;
        const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { customerId: true } });
        if (!b) throw new NotFoundException('Booking not found');
        await this.assertOwnsCustomer(user, b.customerId);
    }

    async assertOwnsInvoice(user: AuthUser, invoiceId: string) {
        if (isStaff(user)) return;
        const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true } });
        if (!inv) throw new NotFoundException('Invoice not found');
        await this.assertOwnsCustomer(user, inv.customerId);
    }
}

@Global()
@Module({ providers: [AccessService], exports: [AccessService] })
export class AccessModule { }
