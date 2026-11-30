const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Not authorized. Session invalid or expired."
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      if (allowedRoles.includes("organizer") && req.user.role === "student") {
        return res.status(403).json({
          message: "Organizer access denied. Your account does not have organizer privileges. Please contact the platform administrator."
        });
      }

      if (allowedRoles.includes("admin")) {
        return res.status(403).json({
          message: "Admin access denied. Explicit administrator privileges required."
        });
      }

      const roleStr = allowedRoles.map(r => r.charAt(0).toUpperCase() + r.slice(1)).join(" or ");
      return res.status(403).json({
        message: `Access denied. ${roleStr} role required.`
      });
    }

    next();
  };
};

module.exports = authorize;
