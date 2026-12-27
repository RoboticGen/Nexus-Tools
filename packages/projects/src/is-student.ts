/** Projects are for students. Someone who is also a mentor or admin can save too. */
export const isStudent = (roles: unknown) => Array.isArray(roles) && roles.includes("student");
