import { clerkMiddleware } from "@clerk/nextjs/server";

const MEMBER_PAGES = ["/tools", "/listings", "/requests", "/incoming", "/admin"];

// Sends signed-out visitors to sign in. This is a convenience only: the real
// access checks are in the Convex functions.
export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;
  if (MEMBER_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`))) {
    await auth.protect();
  }
});

export const config = {
  matcher: ["/((?!_next|.*\\.(?:css|js|png|svg|ico|woff2?)$).*)"],
};
