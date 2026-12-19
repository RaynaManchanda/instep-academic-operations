export function canAccess(route, user) {
  if (!route) return false;
  if (route.public) return true;
  if (!user) return false;
  return !route.roles || route.roles.includes(user.role);
}
export const isAdmin = user => user?.role === "ADMIN";
