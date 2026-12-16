const CUSTOMER_MENU = [
    { label: "Trang chủ", href: "/user" },
    { label: "Cars", href: "/user/cars" },
    { label: "Đặt xe", href: "/user/bookings" },
    { label: "Blog", href: "/user/blog" },
    { label: "Membership", href: "/user/membership" },
    { label: "Khuyến mãi", href: "/user/promotions" },
    { label: "Đánh giá", href: "/user/reviews" },
    { label: "Hóa đơn", href: "/user/invoices" },
    { label: "Thông tin", href: "/user/profile" },
] as const;

export const ROLE_MENU_HEADER = {
    // CUSTOMER accounts previously had no entry, so their header showed no navigation at all
    CUSTOMER: CUSTOMER_MENU,
    USER: CUSTOMER_MENU,

    EMPLOYEE: [
        { label: "Tổng quan", href: "/employee/dashboard" },
        { label: "Hợp đồng", href: "/employee/contracts" },
        { label: "Đặt xe", href: "/employee/bookings" },
        { label: "Khách hàng", href: "/employee/customers" },
        { label: "Thông tin", href: "/employee/informations" },
    ],

    ADMIN: [
        { label: "Tổng quan", href: "/admin/dashboard" },
        { label: "Xe", href: "/admin/vehicles" },
        { label: "Danh mục xe", href: "/admin/vehicle-categories" },
        { label: "Nhân viên", href: "/admin/employees" },
    ],
} as const;
