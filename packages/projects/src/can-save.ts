/** Students, mentors and admins can save projects. */
export const canSaveProjects = (roles: unknown) => Array.isArray(roles) && ["student", "mentor", "admin"].some((role) => roles.includes(role));
