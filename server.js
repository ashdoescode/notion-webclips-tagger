import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { fetchStats, runClassify, runRename, runClassifyAndRename } from "./lib/core.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(join(__dirname, "public")));

app.get("/api/status", async (req, res) => {
  try {
    const stats = await fetchStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

let isRunning = false;

function sseHandler(runFn) {
  return async (req, res) => {
    if (isRunning) {
      res.status(409).json({ error: "An operation is already running." });
      return;
    }

    isRunning = true;
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = ({ type, msg }) => {
      res.write(`data: ${JSON.stringify({ type, msg })}\n\n`);
    };

    try {
      await runFn(emit);
    } catch (err) {
      emit({ type: "error", msg: `Fatal: ${err.message}` });
    } finally {
      isRunning = false;
      res.end();
    }
  };
}

app.post("/api/classify",        sseHandler(runClassify));
app.post("/api/rename",          sseHandler(runRename));
app.post("/api/classify-rename", sseHandler(runClassifyAndRename));

app.listen(PORT, () => {
  console.log(`Web Clips Tagger running at http://localhost:${PORT}`);
});
