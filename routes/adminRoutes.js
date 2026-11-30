const express = require("express");
const { getAllUsers, updateUserRole } = require("../controllers/adminController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

router.use(protect);
router.use(authorize("admin"));

router.get("/users", getAllUsers);
router.put("/users/:id/role", updateUserRole);

module.exports = router;
