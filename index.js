// index.js
const express = require("express");
const axios = require("axios");
const { createClient } = require("redis");

const app = express();
const PORT = 6500;

// ---------------- Redis Setup ----------------
const redisClient = createClient();

redisClient.on("error", (err) => console.log("🔴 Redis Error:", err));
redisClient.on("connect", () => console.log("🟢 Redis connecting..."));
redisClient.on("ready", () => console.log("✅ Redis is ready and connected!"));
redisClient.on("end", () => console.log("⚪ Redis connection closed"));

(async () => {
  await redisClient.connect();
})();

// ---------------- Middleware ----------------
app.use(express.json());

// ---------------- POST Endpoint ----------------
app.post("/growth-summary", async (req, res) => {
  try {
    const { startMonth, startYear, endMonth, endYear } = req.body;

    // Validate input
    if (!startMonth || !startYear || !endMonth || !endYear) {
      return res
        .status(400)
        .json({ error: true, message: "All fields are required" });
    }

    const cacheKey = `growth:${startMonth}-${startYear}:${endMonth}-${endYear}`;

    // ---------------- Check Redis ----------------
    const cached = await redisClient.get(cacheKey);
    if (cached) {
      return res.json({
        error: false,
        source: "cache",
        message: JSON.parse(cached),
      });
    }

    // ---------------- Call External API ----------------
    const response = await axios.post(
      "https://helloomarket.com/api/wfp/getgrowthchartsummary.php",
      { startMonth, startYear, endMonth, endYear },
      {
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        },
        timeout: 30000, // 5 minutes timeout
        validateStatus: false, // to handle 403/other manually
      },
    );

    console.log("🔹 External API status:", response.status);
    console.log("🔹 External API data:", response.data);

    const apiData = response.data;

    if (apiData.error) {
      return res.status(400).json(apiData);
    }

    // ---------------- Save to Redis (24 hours) ----------------
    await redisClient.setEx(cacheKey, 86400, JSON.stringify(apiData.message));

    return res.json({ error: false, source: "api", message: apiData.message });
  } catch (err) {
    console.error(
      "❌ API call failed:",
      err.response?.status,
      err.response?.data || err.message,
    );
    return res
      .status(500)
      .json({ error: true, message: "Internal server error" });
  }
});

// ---------------- Start Server ----------------
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
