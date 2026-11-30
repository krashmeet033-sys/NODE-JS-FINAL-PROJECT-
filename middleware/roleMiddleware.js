const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Not authorized."
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      const roleStr = allowedRoles.map(r => r.charAt(0).toUpperCase() + r.slice(1)).join(" or ");
      return res.status(403).json({
        message: `Access denied. ${roleStr} role required.`
      });
    }

    next();
  };
};

module.exports = authorize;